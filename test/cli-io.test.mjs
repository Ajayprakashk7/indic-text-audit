import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, symlinkSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv, serializeCsv, parseJsonl } from "../dist/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cli.js");
const run = (args, opts = {}) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", cwd: root, ...opts });

const AVAN_LEGACY = "\u0D05\u0D35\u0D28\u0D4D\u200D";
const AVAN_ATOMIC = "\u0D05\u0D35\u0D7B";

test("CSV parsing handles quoted commas, quotes and embedded newlines", () => {
  const { headers, rows } = parseCsv('id,title,body\n1,"a, b","say ""hi""\nthere"\n2,x,y\n');
  assert.deepEqual(headers, ["id", "title", "body"]);
  assert.equal(rows[0].title, "a, b");
  assert.equal(rows[0].body, 'say "hi"\nthere');
  const roundTrip = parseCsv(serializeCsv(headers, rows));
  assert.deepEqual(roundTrip.rows, rows);
});

test("JSONL parsing rejects malformed lines with line numbers", () => {
  assert.equal(parseJsonl('{"id":"1","body":"x"}\n\n{"id":"2","body":"y"}\n').length, 2);
  assert.throws(() => parseJsonl('{"id":"1"}\nnot json\n'), /line 2/);
});

test("CLI analyze: sample corpus FAILs (exit 1), clean corpus PASSes (exit 0)", () => {
  const dirty = run(["analyze", "examples/corpus.csv", "--fields", "title,body", "--as-of", "2026-12-30"]);
  assert.equal(dirty.status, 1);
  assert.match(dirty.stdout, /Verdict: \*\*FAIL\*\*/);
  assert.match(dirty.stdout, /ITA002/);
  assert.match(dirty.stdout, /encoding.*cluster/);
  const clean = run(["analyze", "examples/clean.csv", "--fields", "title,body", "--as-of", "2026-12-30"]);
  assert.equal(clean.status, 0);
  assert.match(clean.stdout, /Verdict: \*\*PASS\*\*/);
});

test("CLI --fail-on thresholds and never", () => {
  const dir = mkdtempSync(join(tmpdir(), "ita-"));
  const file = join(dir, "warn.txt");
  writeFileSync(file, "a\u200Bb"); // ZWSP = warning only
  assert.equal(run(["analyze", file]).status, 0, "warning below default error gate");
  assert.equal(run(["analyze", file, "--fail-on", "warning"]).status, 1);
  assert.equal(run(["analyze", file, "--fail-on", "never"]).status, 0);
  assert.equal(run(["analyze", file, "--fail-on", "bogus"]).status, 2);
});

test("CLI usage errors exit 2", () => {
  assert.equal(run(["analyze"]).status, 2);
  assert.equal(run(["analyze", "does-not-exist.csv"]).status, 2);
  assert.equal(run(["fix", "examples/corpus.csv"]).status, 2, "fix without --out/--in-place refused");
});

test("CLI reports: JSON/MD/HTML written with SHA-256 and escaped HTML", () => {
  const dir = mkdtempSync(join(tmpdir(), "ita-"));
  const input = join(dir, "in.csv");
  writeFileSync(input, `id,body\nx1,"<script>${AVAN_LEGACY}</script>"\n`);
  const out = join(dir, "reports");
  const result = run(["analyze", input, "--out", out, "--name", "r", "--as-of", "2026-12-30", "--fail-on", "never"]);
  assert.equal(result.status, 0);
  const json = JSON.parse(readFileSync(join(out, "r.json"), "utf8"));
  assert.match(json.files[0].sha256, /^[0-9a-f]{64}$/);
  assert.equal(json.totals.countsByRule.ITA002, 1);
  assert.match(readFileSync(join(out, "r.md"), "utf8"), /SHA-256/);
  const html = readFileSync(join(out, "r.html"), "utf8");
  assert.ok(!html.includes("<script>"), "HTML must escape record text");
  assert.match(html, /&lt;script&gt;/);
});

test("baseline suppression applies until expiry, then stops", () => {
  const dir = mkdtempSync(join(tmpdir(), "ita-"));
  const input = join(dir, "in.txt");
  writeFileSync(input, AVAN_LEGACY);
  const baseline = join(dir, "baseline.json");
  writeFileSync(baseline, JSON.stringify({
    suppressions: [{ ruleId: "ITA002", expires: "2027-01-31", reason: "legacy import" }],
  }));
  const before = run(["analyze", input, "--baseline", baseline, "--as-of", "2026-12-30", "--format", "json"]);
  assert.equal(before.status, 0, "suppressed error passes the gate");
  assert.equal(JSON.parse(before.stdout).totals.suppressed, 1);
  const after = run(["analyze", input, "--baseline", baseline, "--as-of", "2027-03-01", "--format", "json"]);
  assert.equal(after.status, 1, "expired suppression no longer applies");
  const report = JSON.parse(after.stdout);
  assert.equal(report.totals.suppressed, 0);
  assert.equal(report.expiredBaselineEntries.length, 1);
});

test("CLI fix writes corrected copy + offset map, original untouched", () => {
  const dir = mkdtempSync(join(tmpdir(), "ita-"));
  const input = join(dir, "corpus.csv");
  const original = `id,body\nml-1,${AVAN_LEGACY}\n`;
  writeFileSync(input, original);
  const out = join(dir, "fixed");
  const result = run(["fix", input, "--out", out]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(input, "utf8"), original, "original must not change");
  const fixed = readFileSync(join(out, "corpus.csv"), "utf8");
  assert.ok(fixed.includes(AVAN_ATOMIC));
  assert.ok(!fixed.includes("\u200D"));
  const map = JSON.parse(readFileSync(join(out, "corpus.csv.offsets.json"), "utf8"));
  assert.equal(map.changes.length, 1);
  assert.equal(map.changes[0].ruleId, "ITA002");
  assert.equal(map.changes[0].recordId, "ml-1");
  assert.equal(map.changes[0].beforeCodepoints, "U+0D28 U+0D4D U+200D");
  assert.match(map.sha256Before, /^[0-9a-f]{64}$/);
  // Re-running fix on the fixed output is a no-op (idempotent at CLI level).
  const out2 = join(dir, "fixed2");
  run(["fix", join(out, "corpus.csv"), "--out", out2]);
  const map2 = JSON.parse(readFileSync(join(out2, "corpus.csv.offsets.json"), "utf8"));
  assert.equal(map2.changes.length, 0);
});

test("CLI fix --in-place rewrites the file when explicitly asked", () => {
  const dir = mkdtempSync(join(tmpdir(), "ita-"));
  const input = join(dir, "note.txt");
  writeFileSync(input, AVAN_LEGACY + "\n");
  const result = run(["fix", input, "--in-place"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(input, "utf8"), AVAN_ATOMIC + "\n");
  assert.ok(existsSync(`${input}.offsets.json`));
});

test("CLI keys exports id,key CSV with colliding chillu variants", () => {
  const dir = mkdtempSync(join(tmpdir(), "ita-"));
  const input = join(dir, "in.jsonl");
  writeFileSync(input, [
    JSON.stringify({ id: "a", body: AVAN_ATOMIC }),
    JSON.stringify({ id: "b", body: AVAN_LEGACY }),
  ].join("\n") + "\n");
  const out = join(dir, "keys.csv");
  const result = run(["keys", input, "--fields", "body", "--out", out]);
  assert.equal(result.status, 0, result.stderr);
  const { rows } = parseCsv(readFileSync(out, "utf8"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].key, rows[1].key);
  assert.equal(rows[0].key, AVAN_ATOMIC);
});

test("CLI rules and --version", () => {
  const rules = run(["rules"]);
  assert.equal(rules.status, 0);
  assert.match(rules.stdout, /ITA002\s+malayalam-legacy-chillu/);
  assert.equal(execFileSync(process.execPath, [cli, "--version"], { encoding: "utf8" }).trim(), "1.0.0");
});

test("directory input is walked recursively and deterministically", () => {
  const dir = mkdtempSync(join(tmpdir(), "ita-"));
  writeFileSync(join(dir, "a.txt"), "clean");
  writeFileSync(join(dir, "b.csv"), `id,body\n1,${AVAN_LEGACY}\n`);
  writeFileSync(join(dir, "ignore.bin"), AVAN_LEGACY);
  const result = run(["analyze", dir, "--format", "json", "--as-of", "2026-12-30"]);
  const report = JSON.parse(result.stdout);
  assert.equal(report.totals.files, 2);
  assert.equal(result.status, 1);
});

test("CSV malformed quote structure, duplicate headers and ragged rows fail without discarding data", () => {
  for (const csv of ["id,body\n1,\"unterminated\n","id,body\n1,\"ok\"tail\n","id,body,body\n1,a,b\n","id,body\n1,a,b\n","id,body\n1\n","id,body\n1,a\"b\n"]) {
    assert.throws(()=>parseCsv(csv),/CSV/i);
  }
  const special=parseCsv("__proto__,body\ntext,other\n");
  assert.equal(Object.getOwnPropertyDescriptor(special.rows[0],"__proto__").value,"text");
  assert.equal(serializeCsv(special.headers,special.rows),"__proto__,body\ntext,other\n");
  const quoted=parseCsv('"a,b"\n""\n');
  assert.deepEqual(parseCsv(serializeCsv(quoted.headers,quoted.rows)),quoted);
});

test("input reader rejects invalid UTF-8, symlinks and supported-extension FIFO without a blocking read", () => {
  const dir=mkdtempSync(join(tmpdir(),"ita-safe-input-"));
  const invalid=join(dir,"invalid.txt");
  writeFileSync(invalid,Buffer.from([0xc0,0xaf]));
  assert.equal(run(["analyze",invalid]).status,2);
  if(process.platform!=="win32") {
    const link=join(dir,"link.txt");
    symlinkSync(invalid,link);
    const linked=run(["analyze",link]);
    assert.equal(linked.status,2);
    const fifo=join(dir,"pipe.txt");
    assert.equal(spawnSync("mkfifo",[fifo]).status,0);
    const result=run(["analyze",fifo],{timeout:3000});
    assert.equal(result.error,undefined);
    assert.equal(result.status,2);
  }
});

test("copy-mode fix refuses original, existing output and flattened basename collisions", () => {
  const root=mkdtempSync(join(tmpdir(),"ita-collision-"));
  const a=join(root,"a"), b=join(root,"b"), out=join(root,"out");
  for(const d of [a,b,out]) mkdirSync(d);
  for(const d of [a,b]) writeFileSync(join(d,"same.txt"),AVAN_LEGACY);
  assert.equal(run(["fix",join(a,"same.txt"),"--out",a]).status,2);
  assert.equal(readFileSync(join(a,"same.txt"),"utf8"),AVAN_LEGACY);
  assert.equal(run(["fix",join(a,"same.txt"),join(b,"same.txt"),"--out",out]).status,2);
  assert.equal(existsSync(join(out,"same.txt")),false);
  writeFileSync(join(out,"same.txt"),"existing");
  assert.equal(run(["fix",join(a,"same.txt"),"--out",out]).status,2);
  assert.equal(readFileSync(join(out,"same.txt"),"utf8"),"existing");
});

test("report and keys never overwrite existing output; report names cannot escape", () => {
  const dir=mkdtempSync(join(tmpdir(),"ita-report-"));
  const input=join(dir,"source.txt");
  writeFileSync(input,AVAN_LEGACY);
  assert.equal(run(["keys",input,"--out",input]).status,2);
  assert.equal(readFileSync(input,"utf8"),AVAN_LEGACY);
  assert.equal(run(["analyze",input,"--out",dir,"--name","../escape"]).status,2);
  const r=join(dir,"result.json");
  writeFileSync(r,"previous");
  assert.equal(run(["analyze",input,"--out",dir,"--name","result"]).status,2);
  assert.equal(readFileSync(r,"utf8"),"previous");
});

test("in-place mode refuses an existing offset map before changing source", () => {
  const dir=mkdtempSync(join(tmpdir(),"ita-inplace-"));
  const input=join(dir,"source.txt");
  writeFileSync(input,AVAN_LEGACY);writeFileSync(input+".offsets.json","previous");
  assert.equal(run(["fix",input,"--in-place"]).status,2);
  assert.equal(readFileSync(input,"utf8"),AVAN_LEGACY);
});

test("JSONL rejects lossy numbers, escaped duplicate keys, and malformed Unicode before writes", () => {
  const fixtures = [
    '{"id":9007199254740993,"body":"safe"}',
    '{"id":"id","meta":{"n":0.10000000000000001}}',
    '{"id":"id","meta":{"n":1e9999}}',
    '{"id":"id","meta":{"n":1e-9999}}',
    '{"id":"id","meta":{"n":-0}}',
    '{"id":"id","meta":{"n":1,"\\u006e":2}}',
    '{"id":"id","meta":[{"x":1,"x":2}]}',
    '{"id":"id","body":"\\ud800"}',
    '{"id":"id","meta":'+ '['.repeat(128)+'0'+']'.repeat(128)+'}'
  ];
  for (const value of fixtures) {
    assert.throws(() => parseJsonl(value), /Unsafe JSONL on line 1/);
    const dir=mkdtempSync(join(tmpdir(),"ita-lossless-"));
    const input=join(dir,"unsafe.jsonl");
    writeFileSync(input,value+"\n");
    const before=readFileSync(input);
    const output=join(dir,"out");
    assert.equal(run(["fix",input,"--out",output]).status,2);
    assert.equal(existsSync(output),false);
    assert.equal(run(["fix",input,"--in-place"]).status,2);
    assert.deepEqual(readFileSync(input),before);
    assert.equal(existsSync(input+".offsets.json"),false);
  }
});

test("JSONL permits exact decimal values, valid supplementary characters and nested distinct keys", () => {
  const raw='{"id":"9007199254740993","body":"😊","number":1.2000e-3,"meta":[{"n":0.1},{"n":0}]}';
  assert.deepEqual(parseJsonl(raw),[{id:"9007199254740993",body:"😊",number:0.0012,meta:[{n:0.1},{n:0}]}]);
});

test("example runner is repeatable without overwriting committed fixtures", () => {
  const sample=join(root,"examples/sample-report.json");
  const before=readFileSync(sample);
  const folders=[];
  for(let i=0;i<2;i++){
    const result=spawnSync(process.execPath,[join(root,"scripts/example.mjs")],{encoding:"utf8",cwd:root});
    assert.equal(result.status,0,result.stderr);
    const directory=result.stdout.match(/Example output: (.+)/)?.[1];
    assert.ok(directory);
    folders.push(directory);
    assert.ok(existsSync(join(directory,"sample-report.json")));
    assert.ok(existsSync(join(directory,"fixed/corpus.csv.offsets.json")));
  }
  assert.notEqual(...folders);
  assert.deepEqual(readFileSync(sample),before);
});

test("installed CLI symlink executes the command instead of falsely exiting success", {skip:process.platform==="win32"},()=>{
  const dir=mkdtempSync(join(tmpdir(),"ita-installed-bin-"));
  const bin=join(dir,"indic-text-audit");
  symlinkSync(cli,bin);
  const help=spawnSync(process.execPath,[bin,"--help"],{encoding:"utf8"});
  assert.equal(help.status,0);
  assert.match(help.stdout,/analyze/);
  const file=join(dir,"fixture.txt");
  writeFileSync(file,"a\u200Bb");
  const result=spawnSync(process.execPath,[bin,"analyze",file,"--format","json"],{encoding:"utf8"});
  assert.equal(result.status,0);
  assert.equal(JSON.parse(result.stdout).totals.countsByRule.ITA013,1);
  const out=join(dir,"fixed");
  assert.equal(spawnSync(process.execPath,[bin,"fix",file,"--out",out],{encoding:"utf8"}).status,0);
  assert.equal(readFileSync(join(out,"fixture.txt"),"utf8"),"ab");
});
