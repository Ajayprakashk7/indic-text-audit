import { createHash } from "node:crypto";
import { readdirSync, lstatSync, openSync, fstatSync, readSync, closeSync, constants } from "node:fs";
import { basename, extname, join, relative } from "node:path";
import type { TextRecord } from "./types.js";

export type InputKind = "text" | "csv" | "jsonl";

export interface LoadedFile {
  path: string;
  /** Display name (relative to cwd when possible). */
  display: string;
  kind: InputKind;
  sha256: string;
  bytes: number;
  raw: string;
  records: TextRecord[];
  /** Parsed rows for csv/jsonl, kept so `fix` can rewrite them. */
  rows?: Array<Record<string, unknown>>;
  headers?: string[];
}

export interface LoadOptions {
  /** Text fields to audit in csv/jsonl. Default: all string fields except the id field. */
  fields?: string[];
  idField?: string;
}

const MAX_INPUT_BYTES = 64 * 1024 * 1024;

const EXT_KIND: Record<string, InputKind> = {
  ".txt": "text",
  ".md": "text",
  ".csv": "csv",
  ".jsonl": "jsonl",
  ".ndjson": "jsonl",
};

/** Expand files/directories (recursive, sorted, deterministic) to input paths. */
export function expandInputs(inputs: string[]): string[] {
  const out: string[] = [];
  const walk = (path: string) => {
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw new Error("Symbolic link input is unsupported; use an authorized regular file or directory.");
    if (stat.isDirectory()) {
      for (const entry of readdirSync(path).sort()) {
        if (entry.startsWith(".")) continue;
        walk(join(path, entry));
      }
    } else if (EXT_KIND[extname(path).toLowerCase()]) {
      if (!stat.isFile()) throw new Error("Expected a regular input file.");
      out.push(path);
    }
  };
  for (const input of inputs) walk(input);
  return [...new Set(out)].sort();
}

export function parseCsv(raw: string): { headers: string[]; rows: Array<Record<string, string>> } {
  const table: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let rowHadSyntax = false;
  // A closing quote must be followed by a delimiter, line break or EOF.
  let state: "plain" | "quoted" | "closed" = "plain";
  const text = raw.replace(/^\uFEFF/, "");
  const finishCell = () => { row.push(cell); cell = ""; state = "plain"; };
  const finishRow = () => {
    finishCell();
    if (rowHadSyntax || row.length > 1 || row[0] !== "") table.push(row);
    row = []; rowHadSyntax = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (state === "quoted") {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else state = "closed";
      } else cell += ch;
      continue;
    }
    if (ch === ",") { rowHadSyntax = true; finishCell(); }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      finishRow();
    } else if (state === "closed") throw new Error("Invalid CSV characters after closing quote.");
    else if (ch === '"') {
      if (cell !== "") throw new Error("Invalid CSV quote inside unquoted cell.");
      state = "quoted"; rowHadSyntax = true;
    } else cell += ch;
  }
  if (state === "quoted") throw new Error("Invalid CSV unterminated quoted field.");
  finishRow();
  if (table.length === 0) return { headers: [], rows: [] };
  const headers = table[0];
  if (headers.some(h => !h) || new Set(headers).size !== headers.length)
    throw new Error("Invalid CSV empty or duplicate header.");
  const rows = table.slice(1).map((cells, i) => {
    if (cells.length !== headers.length) throw new Error(`Invalid CSV column count at data row ${i+1}.`);
    return Object.fromEntries(headers.map((h, idx) => [h, cells[idx]]));
  });
  return { headers, rows };
}

export function serializeCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const esc = (value: unknown): string => {
    const s = value === null || value === undefined ? "" : String(value);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(esc).join(","), ...rows.map((r) => {
    const cells = headers.map((h) => esc(r[h]));
    return cells.length === 1 && cells[0] === "" ? '""' : cells.join(",");
  })].join("\n") + "\n";
}

/** Normalize a JSON number's mathematical decimal spelling for comparison
 * against JSON.stringify(Number(token)), without BigInt or huge powers. */
function decimalIdentity(token: string): string {
  const m = /^(-?)([0-9]+)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/.exec(token);
  if (!m) throw new Error("Invalid JSON number.");
  const fraction = m[3] ?? "";
  const digits = (m[2] + fraction).replace(/^0+/, "");
  if (!digits) return m[1] + "0";
  const exponent = Number(m[4] ?? "0") - fraction.length;
  if (!Number.isSafeInteger(exponent)) throw new Error("JSON number exponent is out of range.");
  const significant = digits.replace(/0+$/, "");
  return m[1] + significant + "e" + (exponent + digits.length - significant.length);
}

/** JSON.parse silently drops duplicate keys and rounds numbers. All JSONL
 * operations reject such ambiguous/lossy input before producing evidence or
 * rewritten records. JSON.parse has already validated the grammar; scan its
 * lexical tokens here, keeping per-object key sets and bounded nesting. */
function assertLosslessJson(raw: string): void {
  const stack: Array<Set<string> | null> = [];
  const numeric = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
  for (let i = 0; i < raw.length;) {
    const ch = raw[i];
    if (ch === "{" || ch === "[") {
      if (stack.length >= 128) throw new Error("JSON nesting exceeds 128 levels.");
      stack.push(ch === "{" ? new Set() : null);
      i++;
    } else if (ch === "}" || ch === "]") {
      stack.pop(); i++;
    } else if (ch === '"') {
      const start = i++;
      while (i < raw.length) {
        if (raw[i] === "\\") i += 2;
        else if (raw[i++] === '"') break;
      }
      const value: string = JSON.parse(raw.slice(start, i));
      if (/\p{Surrogate}/u.test(value)) throw new Error("JSON string contains an unpaired Unicode surrogate.");
      let after = i;
      while (after < raw.length && /[ \t\r\n]/.test(raw[after])) after++;
      const keys = stack[stack.length - 1];
      if (raw[after] === ":" && keys) {
        if (keys.has(value)) throw new Error("JSON object contains a duplicate key.");
        keys.add(value);
      }
    } else if (ch === "-" || /[0-9]/.test(ch)) {
      numeric.lastIndex = i;
      const token = numeric.exec(raw)?.[0];
      if (!token) throw new Error("Invalid JSON number.");
      const value = Number(token);
      if (!Number.isFinite(value) || Object.is(value, -0) ||
          (Number.isInteger(value) && !Number.isSafeInteger(value)) ||
          decimalIdentity(token) !== decimalIdentity(JSON.stringify(value))) {
        throw new Error("JSON number cannot be represented and rewritten without loss.");
      }
      i = numeric.lastIndex;
    } else {
      i++;
    }
  }
}

export function parseJsonl(raw: string): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  raw.split(/\r?\n/).forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error(`Invalid JSON on line ${idx + 1}`);
    }
    try { assertLosslessJson(trimmed); }
    catch (err) { throw new Error(`Unsafe JSONL on line ${idx + 1}: ${(err as Error).message}`); }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error(`JSONL line ${idx + 1} is not an object`);
    }
    rows.push(parsed as Record<string, unknown>);
  });
  return rows;
}

function recordsFromRows(
  rows: Array<Record<string, unknown>>,
  source: string,
  options: LoadOptions,
): TextRecord[] {
  const idField = options.idField ?? "id";
  const records: TextRecord[] = [];
  rows.forEach((row, idx) => {
    const id = row[idField] !== undefined && row[idField] !== "" ? String(row[idField]) : `row-${idx + 1}`;
    const fields = options.fields ?? Object.keys(row).filter((k) => k !== idField && typeof row[k] === "string");
    for (const field of fields) {
      const value = row[field];
      if (typeof value === "string" && value.length > 0) {
        records.push({ id, text: value, source, field });
      }
    }
  });
  return records;
}

export function loadFile(path: string, options: LoadOptions = {}): LoadedFile {
  if (!lstatSync(path).isFile()) throw new Error("Expected a regular, non-symlink input file.");
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0));
  let buffer: Buffer;
  try {
    const before = fstatSync(fd);
    if (!before.isFile() || before.size > MAX_INPUT_BYTES) throw new Error("Input must be a regular file of at most 64 MiB.");
    buffer = Buffer.allocUnsafe(before.size + 1);
    let used = 0;
    while (used < buffer.length) {
      const n = readSync(fd, buffer, used, buffer.length - used, null);
      if (n === 0) break;
      used += n;
    }
    const after = fstatSync(fd);
    if (used !== before.size || before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs)
      throw new Error("Input changed during read; retry with a stable snapshot.");
    buffer = buffer.subarray(0, used);
  } finally { closeSync(fd); }
  // Do not turn malformed bytes into replacement glyphs, which fix could
  // write back as irreversible text loss. Preserve any UTF-8 BOM for audit.
  const raw = new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(buffer);
  const kind = EXT_KIND[extname(path).toLowerCase()] ?? "text";
  const display = relative(process.cwd(), path) || basename(path);
  const base: LoadedFile = {
    path,
    display,
    kind,
    sha256: createHash("sha256").update(buffer).digest("hex"),
    bytes: buffer.length,
    raw,
    records: [],
  };
  if (kind === "csv") {
    const { headers, rows } = parseCsv(raw);
    base.headers = headers;
    base.rows = rows;
    base.records = recordsFromRows(rows, display, options);
  } else if (kind === "jsonl") {
    const rows = parseJsonl(raw);
    base.rows = rows;
    base.records = recordsFromRows(rows, display, options);
  } else {
    base.records = [{ id: display, text: raw, source: display }];
  }
  return base;
}

export function loadInputs(inputs: string[], options: LoadOptions = {}): LoadedFile[] {
  return expandInputs(inputs).map((path) => loadFile(path, options));
}
