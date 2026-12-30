import { mkdtempSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = mkdtempSync(join(tmpdir(), "ita-example-"));
const cli = join(root, "dist/cli.js");
const invoke = args => spawnSync(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit" });
const analysis = invoke(["analyze", "examples/corpus.csv", "--fields", "title,body", "--out", out,
  "--name", "sample-report", "--keys-out", join(out, "keys.csv"), "--as-of", "2026-12-30"]);
if (![0, 1].includes(analysis.status)) process.exit(2);
const fixed = invoke(["fix", "examples/corpus.csv", "--fields", "title,body", "--out", join(out, "fixed")]);
if (fixed.status !== 0) process.exit(2);
console.log("Example output: " + out);
