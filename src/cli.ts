#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync, lstatSync, renameSync, unlinkSync, realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseConfig, FAIL_ON, type Config } from "./config.js";
import { fixText } from "./fix.js";
import { expandInputs, loadFile, serializeCsv, type LoadedFile } from "./io.js";
import { analyzeCorpus, renderHtml, renderMarkdown, type Baseline } from "./report.js";
import { RULES } from "./rules/catalogue.js";
import { searchKey } from "./searchkey.js";
import type { PolicyOptions, Severity } from "./types.js";

const VERSION = "1.0.0";

const HELP = `indic-text-audit ${VERSION} — audit Indic text corpora for encoding variants
that break search, dedupe, sorting and ML datasets. Offline, deterministic.

Usage:
  indic-text-audit analyze <path...> [options]   Audit files/directories (default command)
  indic-text-audit fix <path...> (--out <dir> | --in-place) [policy options]
  indic-text-audit keys <path...> [--out <file.csv>]
  indic-text-audit rules                          Print the rule catalogue
  indic-text-audit --help | --version

Inputs: .txt/.md files, .csv, .jsonl; directories are walked recursively.

Options:
  --fields a,b        Text fields to audit in CSV/JSONL (default: all string fields except id)
  --id-field name     Record id field (default: id)
  --config file.json  JSON config: {fields, idField, failOn, policy:{...}}
  --format json|md|html|all   Report format(s) written with --out (default: md summary to stdout)
  --out dir|file      analyze: report directory; fix: output directory; keys: CSV file
  --name name         Report base name (default: indic-text-audit-report)
  --fail-on error|warning|info|never   CI gate threshold (default: error)
  --baseline file.json  Suppressions with expiry: {suppressions:[{ruleId,file?,recordId?,expires,reason?}]}
  --as-of YYYY-MM-DD  Date for baseline expiry (default: today UTC)
  --keys-out file.csv Also export search keys (id,key) during analyze

Policy options for fix (never applied silently):
  --anusvara          Convert Devanagari nasal+virama to anusvara
  --strip-stray-zwnj  Remove stray ZWNJ (ZWNJ after virama is always kept)
  --keep-zwsp         Keep zero-width spaces
  --fix-spacing       Collapse double spaces, drop space before punctuation

Exit codes: 0 = pass / done, 1 = findings at or above --fail-on, 2 = usage or I/O error.
`;

interface Args {
  command: string;
  paths: string[];
  flags: Map<string, string | true>;
}

function parseArgs(argv: string[]): Args {
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  const booleanFlags = new Set(["in-place", "anusvara", "strip-stray-zwnj", "keep-zwsp", "fix-spacing", "help", "version"]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const name = arg.slice(2);
      if (booleanFlags.has(name)) flags.set(name, true);
      else {
        const value = argv[++i];
        if (value === undefined) throw new Error(`Flag --${name} needs a value`);
        flags.set(name, value);
      }
    } else positional.push(arg);
  }
  let command = "analyze";
  if (positional.length > 0 && ["analyze", "fix", "keys", "rules"].includes(positional[0])) {
    command = positional.shift() as string;
  }
  return { command, paths: positional, flags };
}

function flagString(flags: Map<string, string | true>, name: string): string | undefined {
  const v = flags.get(name);
  return typeof v === "string" ? v : undefined;
}

function loadConfig(flags: Map<string, string | true>): Config {
  const path = flagString(flags, "config");
  if (!path) return {};
  const text = readFileSync(path, "utf8");
  try {
    return parseConfig(text);
  } catch (err) {
    throw new Error(`Invalid config ${path}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function resolveOptions(flags: Map<string, string | true>, config: Config) {
  const fieldsFlag = flagString(flags, "fields");
  const failOnFlag = flagString(flags, "fail-on");
  const failOn = (failOnFlag ?? config.failOn ?? "error") as Severity | "never";
  if (!FAIL_ON.includes(failOn)) {
    throw new Error(`Invalid --fail-on value: ${failOn}`);
  }
  return {
    fields: fieldsFlag ? fieldsFlag.split(",").map((s) => s.trim()).filter(Boolean) : config.fields,
    idField: flagString(flags, "id-field") ?? config.idField,
    failOn,
  };
}

function policyFromFlags(flags: Map<string, string | true>, config: Config): PolicyOptions {
  return {
    ...config.policy,
    ...(flags.has("anusvara") ? { anusvaraToAnusvara: true } : {}),
    ...(flags.has("strip-stray-zwnj") ? { stripStrayZwnj: true } : {}),
    ...(flags.has("keep-zwsp") ? { stripZwsp: false } : {}),
    ...(flags.has("fix-spacing") ? { fixSpacing: true } : {}),
  };
}

function loadAll(paths: string[], options: { fields?: string[]; idField?: string }): LoadedFile[] {
  if (paths.length === 0) throw new Error("No input paths given");
  const expanded = expandInputs(paths);
  if (expanded.length === 0) throw new Error("No supported input files (.txt/.md/.csv/.jsonl) found");
  return expanded.map((p) => loadFile(p, options));
}

/** All newly created report/copy files use exclusive creation. Preflight
 * the whole named set so ordinary collisions do not produce partial output. */
function assertNewOutputs(paths: string[]): void {
  const names = new Set<string>();
  for (const path of paths) {
    // Resolve an existing parent when possible (catches ordinary aliases).
    let full = resolve(path);
    try { full = join(realpathSync(dirname(full)), basename(full)); }
    catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
    if (names.has(full)) throw new Error("Output paths collide; choose distinct new destinations.");
    names.add(full);
    try { lstatSync(path); throw new Error("Output already exists; choose a new destination."); }
    catch (err) { if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; }
  }
}
function writeNew(path: string, value: string): void {
  mkdirSync(dirname(path) || ".", { recursive: true });
  writeFileSync(path, value, { flag: "wx", mode: 0o600 });
}

function cmdAnalyze(args: Args): number {
  const config = loadConfig(args.flags);
  const options = resolveOptions(args.flags, config);
  const files = loadAll(args.paths, options);
  let baseline: Baseline | undefined;
  const baselinePath = flagString(args.flags, "baseline");
  if (baselinePath) baseline = JSON.parse(readFileSync(baselinePath, "utf8")) as Baseline;
  const report = analyzeCorpus(files, {
    failOn: options.failOn,
    baseline,
    asOf: flagString(args.flags, "as-of"),
    version: VERSION,
  });

  const out = flagString(args.flags, "out");
  const format = flagString(args.flags, "format") ?? (out ? "all" : "md");
  if (!["json", "md", "html", "all"].includes(format)) throw new Error(`Invalid --format: ${format}`);
  const keysOut = flagString(args.flags, "keys-out");
  if (out) {
    const name = flagString(args.flags, "name") ?? "indic-text-audit-report";
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(name) || name.endsWith("."))
      throw new Error("Invalid report base name.");
    const entries: [string, string][] = [];
    if (format === "json" || format === "all") entries.push([join(out, `${name}.json`), JSON.stringify(report, null, 2) + "\n"]);
    if (format === "md" || format === "all") entries.push([join(out, `${name}.md`), renderMarkdown(report)]);
    if (format === "html" || format === "all") entries.push([join(out, `${name}.html`), renderHtml(report)]);
    assertNewOutputs([...entries.map(([p]) => p), ...(keysOut ? [keysOut] : [])]);
    for (const [p, value] of entries) writeNew(p, value);
    console.log(`Reports written to ${out} (${name}.*)`);
  } else if (format === "json") {
    console.log(JSON.stringify(report, null, 2));
  } else if (format === "html") {
    console.log(renderHtml(report));
  } else {
    console.log(renderMarkdown(report));
  }

  if (keysOut) writeKeys(files, keysOut);

  console.error(
    `indic-text-audit: ${report.verdict} — ${report.totals.findings} findings ` +
    `(${report.totals.countsBySeverity.error} error, ${report.totals.countsBySeverity.warning} warning, ${report.totals.countsBySeverity.info} info), ` +
    `${report.clusters.length} duplicate clusters (${report.clusters.filter((c) => c.kind === "encoding").length} encoding)`,
  );
  return report.verdict === "FAIL" ? 1 : 0;
}

function writeKeys(files: LoadedFile[], outPath: string): void {
  const rows = files.flatMap((f) => f.records.map((r) => ({ id: r.id, key: searchKey(r.text) })));
  assertNewOutputs([outPath]);
  writeNew(outPath, serializeCsv(["id", "key"], rows));
}

function cmdKeys(args: Args): number {
  const config = loadConfig(args.flags);
  const options = resolveOptions(args.flags, config);
  const files = loadAll(args.paths, options);
  const out = flagString(args.flags, "out");
  if (out) {
    writeKeys(files, out);
    console.error(`Wrote ${files.reduce((n, f) => n + f.records.length, 0)} search keys to ${out}`);
  } else {
    const rows = files.flatMap((f) => f.records.map((r) => ({ id: r.id, key: searchKey(r.text) })));
    process.stdout.write(serializeCsv(["id", "key"], rows));
  }
  return 0;
}

function cmdFix(args: Args): number {
  const config = loadConfig(args.flags);
  const options = resolveOptions(args.flags, config);
  const policy = policyFromFlags(args.flags, config);
  const out = flagString(args.flags, "out");
  const inPlace = args.flags.has("in-place");
  if (!out && !inPlace) {
    throw new Error("fix requires --out <dir> or an explicit --in-place (originals are never modified silently)");
  }
  if (out && inPlace) throw new Error("Use either --out or --in-place, not both");
  const files = loadAll(args.paths, options);
  const idField = options.idField ?? "id";
  let totalChanges = 0;
  const targets = files.map(file => inPlace ? file.path : join(out as string, basename(file.path)));
  assertNewOutputs(targets.flatMap(p => inPlace ? [`${p}.offsets.json`] : [p, `${p}.offsets.json`]));

  for (const [index, file] of files.entries()) {
    const changes: Array<Record<string, unknown>> = [];
    let fixedRaw: string;
    if (file.kind === "text") {
      const result = fixText(file.raw, policy);
      fixedRaw = result.text;
      for (const c of result.changes) changes.push({ recordId: file.display, ...c });
    } else {
      const rows = (file.rows ?? []).map((row) => ({ ...row }));
      rows.forEach((row, idx) => {
        const id = row[idField] !== undefined && row[idField] !== "" ? String(row[idField]) : `row-${idx + 1}`;
        const fields = options.fields ?? Object.keys(row).filter((k) => k !== idField && typeof row[k] === "string");
        for (const field of fields) {
          const value = row[field];
          if (typeof value !== "string" || value.length === 0) continue;
          const result = fixText(value, policy);
          row[field] = result.text;
          for (const c of result.changes) changes.push({ recordId: id, field, ...c });
        }
      });
      fixedRaw = file.kind === "csv"
        ? serializeCsv(file.headers ?? [], rows)
        : rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
    }
    totalChanges += changes.length;
    const target = targets[index];
    const mapPath = `${target}.offsets.json`;
    const map = JSON.stringify({ file: file.display, sha256Before: file.sha256, changes }, null, 2) + "\n";
    if (inPlace) {
      // Explicit in-place mode, only in trusted directories. Stage a replacement
      // beside the original, use no broader permission bits, and recheck source bytes.
      const original = lstatSync(target);
      if (!original.isFile() || original.nlink !== 1 || loadFile(target).sha256 !== file.sha256)
        throw new Error("In-place source changed or is not a single-link regular file.");
      const temp = join(dirname(target), `.ita-${randomUUID()}.tmp`);
      let created = false;
      try {
        writeFileSync(temp, fixedRaw, { flag: "wx", mode: original.mode & 0o777 });
        created = true;
        const current = lstatSync(target);
        if (!current.isFile() || current.nlink !== 1 || original.ino !== current.ino ||
            original.dev !== current.dev || loadFile(target).sha256 !== file.sha256)
          throw new Error("In-place source changed; retry with a stable snapshot.");
        writeNew(mapPath, map);
        renameSync(temp, target);
        created = false;
      } finally { if (created) unlinkSync(temp); }
    } else {
      writeNew(target, fixedRaw);
      writeNew(mapPath, map);
    }
    console.log(`${file.display}: ${changes.length} changes -> ${target} (offset map: ${mapPath})`);
  }
  console.error(`indic-text-audit fix: ${totalChanges} changes across ${files.length} files`);
  return 0;
}

function cmdRules(): number {
  for (const rule of RULES) {
    console.log(`${rule.id}  ${rule.name}  [${rule.severity}, ${rule.fixClass}]  (${rule.scripts})`);
    console.log(`  Codepoints: ${rule.codepoints}`);
    console.log(`  ${rule.explanation}`);
  }
  return 0;
}

export function main(argv: string[]): number {
  try {
    const args = parseArgs(argv);
    if (args.flags.has("help") || argv.length === 0) {
      console.log(HELP);
      return 0;
    }
    if (args.flags.has("version")) {
      console.log(VERSION);
      return 0;
    }
    switch (args.command) {
      case "analyze": return cmdAnalyze(args);
      case "fix": return cmdFix(args);
      case "keys": return cmdKeys(args);
      case "rules": return cmdRules();
      default: throw new Error(`Unknown command: ${args.command}`);
    }
  } catch (err) {
    console.error(`indic-text-audit: error: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }
}

let invokedDirectly = false;
try {
  invokedDirectly = Boolean(process.argv[1]) &&
    realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
} catch { invokedDirectly = false; }
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
