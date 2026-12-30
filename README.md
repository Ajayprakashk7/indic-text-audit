# indic-text-audit

[![CI](https://github.com/Ajayprakashk7/indic-text-audit/actions/workflows/ci.yml/badge.svg)](https://github.com/Ajayprakashk7/indic-text-audit/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Find invisible encoding differences before they break search, deduplication
or dataset quality.** An offline Indic text audit, with deterministic search
keys, rule-level findings, UTF-16 offset maps and CI gates.

[Browse the project](https://ajayprakashk7.github.io/indic-text-audit/) ·
[Source releases](https://github.com/Ajayprakashk7/indic-text-audit/releases) ·
[Normalization policy](docs/policy.md)

### Same word. Different bytes.

In this fictional Malayalam example, legacy chillu and atomic chillu render
similarly but are distinct Unicode sequences. The library detects the specific
encoding variation and maps both to the same search key.

| Input | Ending encoding | Search key |
|---|---|---|
| അവന്‍ | `U+0D28 U+0D4D U+200D` | അവൻ |
| അവൻ | `U+0D7B` | അവൻ |

The actual `fixText` result for the first spelling reports rule **ITA002**,
original offset **2**, new offset **2**, and the exact before/after codepoints.
Search keys are for indexing, not for displaying original text.

Run the included synthetic corpus after building:

```sh
node dist/cli.js analyze \
  examples/corpus.csv \
  --fields title,body
```

```text
FAIL — 14 findings
9 error · 3 warning · 2 info
5 encoding-duplicate clusters
Exit code: 1 (CI gate)
```

This summary is taken from the actual CLI run on
[the fictional fixture](examples/corpus.csv). See the complete
[Markdown report](examples/sample-report.md) and
[JSON evidence](examples/sample-report.json). The clean fixture passes.

**Scope.** Malayalam, Hindi/Devanagari, Bengali, Tamil, Telugu, Kannada,
Gujarati, Gurmukhi and Odia. Zero runtime dependencies; fully offline.
The tool is a conservative encoding QA layer, not a linguistic proof of
semantic equivalence. Policies and original text remain explicit.

## Why not just NFC / an existing normalizer?

- NFC does not touch legacy chillu, and does **not** compose two-part vowel
  signs in Devanagari, Gujarati, Gurmukhi, Telugu or Kannada (those composed
  signs have no canonical decomposition) — verified in the test suite.
- [libindic/normalizer](https://github.com/libindic/normalizer) and the
  [Indic NLP Library](https://github.com/anoopkunchukuttan/indic_nlp_library)
  are Python *transform* libraries: they rewrite text, but do not audit a
  corpus, report per-rule findings with examples, cluster encoding
  duplicates, emit search keys, or gate CI. OpenMed's IndicNormalizer is a
  clinical-text preprocessing step with the same transform-only shape.
- This tool is the QA layer around normalization: it tells you *what* is
  inconsistent, *where*, and *which records collide*, rather than promising meaning preservation for every text. Policy choices
  (anusvara spelling, ZWNJ-after-virama)
  are reported, not rewritten, unless you opt in. See
  [docs/policy.md](docs/policy.md).

## Quick start (from source)

Build from source using Node.js 20 or newer:

```bash
git clone https://github.com/Ajayprakashk7/indic-text-audit.git
cd indic-text-audit
npm ci --ignore-scripts
npm run build
node dist/cli.js analyze examples/corpus.csv --fields title,body
# Verdict: FAIL on the bundled fixture — see Sample run below
```

Inputs must be stable, regular UTF-8 files (up to 64 MiB per file); symlinks, non-regular files, malformed CSV quoting/headers/row lengths and invalid UTF-8 fail explicitly instead of silently dropping data. Use trusted input and output directories; this is not a filesystem sandbox. Reports, keys and copy-mode fixes require new destinations; duplicate output names are rejected. Explicit in-place fixes stage the replacement beside the original and recheck bytes before renaming. Multi-file writes are not atomic: after an IO failure inspect the outputs before retrying.

Requires Node.js >= 20. No runtime dependencies (TypeScript is a dev
dependency only).

## Usage

```bash
# Audit a corpus (CSV/JSONL text fields, .txt/.md files, or directories)
node dist/cli.js analyze examples/corpus.csv --fields title,body

# CI gate: exit 1 when findings reach the threshold (default: error)
node dist/cli.js analyze data/ --fields title,body --fail-on warning

# Reports (JSON + Markdown + HTML, with SHA-256 of every input)
node dist/cli.js analyze data/ --out reports --name audit

# Search keys for indexing (id,key CSV)
node dist/cli.js keys data/corpus.csv --fields body --out keys.csv

# Fix into a copy, with a per-change offset map (originals untouched)
node dist/cli.js fix data/corpus.csv --fields title,body --out fixed/

# Rule catalogue
node dist/cli.js rules
```

Exit codes: `0` pass/done, `1` findings at or above `--fail-on`,
`2` usage or I/O error.

## Sample run (real output)

The bundled fictional corpus (`examples/corpus.csv`: invented Malayalam,
Hindi and Bengali records with planted encoding duplicates) fails the gate;
`examples/clean.csv` passes with zero findings.

```markdown
# indic-text-audit report

- Verdict: **FAIL** (fail-on: error)
- As of: 2026-12-30
- Files: 1, records: 17, findings: 14
- Severity: 9 error, 3 warning, 2 info

## Findings by rule

| Rule | Severity | Fix class | Count |
|---|---|---|---|
| ITA002 malayalam-legacy-chillu | error | safe-fix | 1 |
| ITA003 malayalam-chillu-stray-joiner | error | safe-fix | 1 |
| ITA005 two-part-vowel-decomposed | error | safe-fix | 2 |
| ITA006 nukta-precomposed | error | safe-fix | 1 |
| ITA007 bengali-nukta-precomposed | error | safe-fix | 2 |
| ITA008 anusvara-nasal-variant | warning | policy-fix | 1 |
| ITA013 zwsp | warning | safe-fix | 1 |
| ITA014 bom | error | safe-fix | 1 |
| ITA016 bidi-control | error | safe-fix | 1 |
| ITA018 mixed-script-word | warning | report-only | 1 |
| ITA019 digit-mixing | info | report-only | 1 |
| ITA020 double-space | info | policy-fix | 1 |

## Files


## Duplicate clusters (excerpt)

- **encoding** cluster, key `क़िला पुराना है`, 2 records (2 distinct raw texts): `hi-003`, `hi-004`
  - First difference: `U+0958` vs `U+0915 U+093C`
- **encoding** cluster, key `संगीत कथा`, 2 records (2 distinct raw texts): `hi-001`, `hi-002`
  - First difference: `U+0902` vs `U+0919 U+094D`
- **encoding** cluster, key `মেয়েটি বই পড়ে`, 3 records (2 distinct raw texts): `bn-001`, `bn-002`, `bn-003`
  - First difference: `U+09DF U+09C7 U+099F U+09BF U+0020 U+09AC U+0987 U+0020 U+09AA U+09DC` vs `U+09AF U+09BC U+09C7 U+099F U+09BF U+0020 U+09AC U+0987 U+0020 U+09AA U+09A1 U+09BC`
```

Console summary line:

```
indic-text-audit: FAIL — 14 findings (9 error, 3 warning, 2 info), 5 duplicate clusters (5 encoding)
```

Generated artefacts live in `examples/`: `sample-report.json/.md/.html`,
`keys.csv`, and `fixed/corpus.csv` with `fixed/corpus.csv.offsets.json`.
Run `npm run example` to produce a new verified example set in a uniquely created temporary directory. Committed examples are never overwritten.

## What it checks

| ID | Rule | Severity | Fix class | Scripts |
|---|---|---|---|---|
| ITA001 | non-nfc | warning | safe-fix | all |
| ITA002 | malayalam-legacy-chillu | error | safe-fix | Malayalam |
| ITA003 | malayalam-chillu-stray-joiner | error | safe-fix | Malayalam |
| ITA004 | malayalam-legacy-chillu-like | warning | report-only | Malayalam |
| ITA005 | two-part-vowel-decomposed | error | safe-fix | Malayalam, Tamil, Telugu, Kannada, Devanagari, Bengali, Gujarati, Gurmukhi, Odia |
| ITA006 | nukta-precomposed | error | safe-fix | Devanagari, Gurmukhi, Odia |
| ITA007 | bengali-nukta-precomposed | error | safe-fix | Bengali |
| ITA008 | anusvara-nasal-variant | warning | policy-fix | Devanagari |
| ITA009 | bengali-phala-joiner | warning | policy-fix | Bengali |
| ITA010 | stray-zwj | warning | safe-fix | all |
| ITA011 | zwnj-after-virama | info | report-only | all Indic |
| ITA012 | stray-zwnj | warning | policy-fix | all |
| ITA013 | zwsp | warning | safe-fix | all |
| ITA014 | bom | error | safe-fix | all |
| ITA015 | soft-hyphen | warning | safe-fix | all |
| ITA016 | bidi-control | error | safe-fix | all |
| ITA017 | bidi-mark | info | report-only | all |
| ITA018 | mixed-script-word | warning | report-only | Indic + Latin, or two Indic scripts |
| ITA019 | digit-mixing | info | report-only | all Indic |
| ITA020 | double-space | info | policy-fix | all |
| ITA021 | punctuation-spacing | info | policy-fix | all |
| ITA022 | control-character | error | safe-fix | all |
| ITA023 | malayalam-chillu-no-joiner | info | report-only | Malayalam |
| ITA024 | malayalam-ambiguous-legacy-rra | error | report-only | Malayalam |
| ITA025 | malayalam-legacy-stacked-rra | info | report-only | Malayalam |

Full codepoint tables and rationale: [docs/rules.md](docs/rules.md).
Search-key specification: [docs/search-key.md](docs/search-key.md).

Fix classes:

- **safe-fix** — canonical-equivalent rewrites and invisible-junk removal;
  applied by `fix`. Idempotent: `fix(fix(x)) == fix(x)`, tested.
- **policy-fix** — applied only with an explicit flag (`--anusvara`,
  `--strip-stray-zwnj`, `--fix-spacing`).
- **report-only** — never rewritten (mixed-script words, digit mixing,
  ZWNJ-after-virama, bidi marks, chillu-like half forms).

## Library API

```ts
import { auditText, fixText, searchKey, clusterDuplicates } from "indic-text-audit";

auditText(text);        // { findings, countsByRule, countsBySeverity, maxSeverity }
fixText(text, policy?); // { text, changes: [{ ruleId, originalOffset, newOffset, before, after, ... }] }
searchKey(text);        // canonical key for indexing/matching
clusterDuplicates(records); // encoding vs exact duplicate clusters, with codepoint diffs
```

## Baseline suppressions (with expiry)

Known legacy issues can be suppressed per rule/file/record — but every
suppression carries an expiry date, after which it stops applying and is
reported as expired, so baselines cannot silently become permanent:

```json
{ "suppressions": [
  { "ruleId": "ITA020", "file": "corpus.csv", "expires": "2027-06-30",
     "reason": "Legacy CMS export; spacing cleanup scheduled." }
] }
```

```bash
node dist/cli.js analyze data/ --baseline baseline.json --as-of 2026-12-30
```

## Limitations

- Not a spellchecker, grammar checker, transliterator or OCR tool.
- Shaping/font rendering issues are out of scope; this audits codepoints.
- Mixed-script and digit-mixing findings need human judgement.
- Anusvara conversion is offered for Devanagari only; in Malayalam/Bengali
  the nasal conjunct is standard orthography and is not flagged.
- CSV/JSONL field selection is explicit (`--fields`); nested JSON objects
  are not traversed.
- Search keys are for matching/indexing only — never display them as text.

## Development

```bash
npm ci --ignore-scripts
npm test        # build + node --test
npm run example # write a new temporary report, keys and fixed copy
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidance, or pick a [good first issue](https://github.com/Ajayprakashk7/indic-text-audit/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22).

## License

[MIT](LICENSE)


**JSONL integrity:** JSONL input must be unambiguous and exactly representable by
the JavaScript JSON data model. Duplicate keys (including escaped aliases and
nested objects), unsafe integers, nonfinite/overflowing or rounded decimals,
negative zero, unpaired Unicode surrogates, and nesting deeper than 128 are
rejected rather than silently rewritten. Use JSON strings for exact large
identifiers, monetary decimals or values outside the safe number range.
