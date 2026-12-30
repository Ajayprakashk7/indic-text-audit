# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Recognize the exact no-joiner Malayalam legacy n-rra conjunct (ITA025,
  informational): search matches the Unicode-recommended stacked spelling
  but fix preserves the original. The explicit visible-candrakkala ZWNJ
  n-rra is no longer misclassified as word-final or folded to side-by-side.
  Rebuild affected search indexes.


- Report ambiguous Malayalam legacy na + virama + ZWJ + rra (ITA024)
  without selecting stacked or side-by-side spellings. Fix preserves the
  exact sequence, and search keys no longer silently merge it with either
  interpretation. Rebuild affected existing indexes.

- The CLI now rejects invalid configuration keys and values before reading
  inputs or writing fixes. Error messages identify the file and setting.
- The CLI entry point also runs from Windows paths and paths with spaces.

## [1.0.0] - 2026-12-30

### Added

- Corpus audit for .txt/.md/CSV/JSONL (configurable text fields, recursive
  directories) with per-file and corpus findings, rule IDs, counts and
  codepoint-dump examples.
- 23 rules (ITA001–ITA023): non-NFC; Malayalam legacy chillu (all six),
  chillu+stray joiner, chillu-like half forms, word-final chillu without
  joiner; two-part vowel-sign decomposition across nine scripts (including
  pairs NFC cannot compose); Devanagari/Gurmukhi/Odia and Bengali nukta
  precomposed forms; Devanagari anusvara vs nasal-virama variants; Bengali
  ya-phala/ra-phala joiners; stray ZWJ/ZWNJ, ZWNJ-after-virama, ZWSP, BOM,
  soft hyphen, bidi controls/marks, control characters; mixed-script words;
  digit mixing; spacing.
- Safe/policy/report-only fix classes; meaning-bearing choices are never
  rewritten silently.
- Canonical search keys (documented pipeline) with CSV export.
- Duplicate clustering: encoding duplicates vs exact duplicates, with
  codepoint-level diffs.
- Fix mode writing corrected copies (never in place unless `--in-place`)
  with per-change offset-map JSON; idempotent.
- CI gate: exit codes, `--fail-on` severity threshold, JSON/Markdown/HTML
  reports with SHA-256 input hashes, baseline suppressions with expiry.
- Library API: `auditText`, `fixText`, `searchKey`, `clusterDuplicates`,
  `analyzeCorpus`, plus types. Zero runtime dependencies.
- Fictional Malayalam+Hindi+Bengali sample corpus (FAIL with 5 encoding
  clusters) and clean corpus (PASS), generated reports, keys and fixed copy.
