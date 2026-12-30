import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseConfig } from "../dist/config.js";

test("optional settings preserve explicit false and exact column names", () => {
  const config = {
    fields: ["title", "Story Text"],
    idField: "story_id",
    failOn: "never",
    policy: { fixSpacing: false, stripZwsp: false, stripStrayZwnj: true, anusvaraToAnusvara: true },
  };
  assert.deepEqual(parseConfig(JSON.stringify(config)), config);
  assert.deepEqual(parseConfig("{}"), {});
});

test("invalid settings identify the key and expected shape", () => {
  for (const [input, message] of [
    ["{", /valid JSON/],
    ["null", /JSON object/],
    ["[]", /JSON object/],
    ['{"fields":"title"}', /fields: expected an array/],
    ['{"fields":["title",0]}', /fields\[1\]: expected a non-empty field name/],
    ['{"idField":" "}', /idField: expected a non-empty field name/],
    ['{"failOn":"fatal"}', /failOn: expected one of error, warning, info, never/],
    ['{"failon":"info"}', /failon: expected one of .*failOn/],
    ['{"policy":[]}', /policy: expected an object/],
    ['{"policy":{"fixSpace":true}}', /policy\.fixSpace: expected one of .*fixSpacing/],
    ['{"policy":{"stripZwsp":0}}', /policy\.stripZwsp: expected true or false/],
  ]) {
    assert.throws(() => parseConfig(input), message);
  }
});

test("fix rejects a quoted boolean before writing output", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "ita-config-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, "story.txt");
  const config = join(dir, "settings.json");
  const out = join(dir, "fixed");
  writeFileSync(input, "A  fictional story.");
  writeFileSync(config, '{"policy":{"fixSpacing":"false"}}');
  const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const run = () => spawnSync(process.execPath, [cli, "fix", input, "--config", config, "--out", out], {
    encoding: "utf8",
  });
  const bad = run();
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /settings\.json: policy\.fixSpacing: expected true or false/);
  assert.equal(existsSync(out), false);

  writeFileSync(config, '{"policy":{"fixSpacing":true}}');
  const good = run();
  assert.equal(good.status, 0, good.stderr);
  assert.equal(readFileSync(join(out, "story.txt"), "utf8"), "A fictional story.");
});
