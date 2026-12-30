# Policy decisions

The tool's core promise: **never silently change meaning.**

- **Safe fixes** are canonical-equivalent rewrites (NFC, atomic chillu,
  composed vowel signs, decomposed nukta) or removal of invisible junk
  (BOM, bidi controls, soft hyphen, stray ZWJ, ZWSP). They cannot change
  what the text says. ZWSP removal can change line-break opportunities;
  `--keep-zwsp` opts out.
- **Anusvara vs nasal+virama** is a spelling-style choice in Devanagari and
  standard orthography (nasal conjunct) in Malayalam/Bengali. It is
  reported for Devanagari, converted only with `--anusvara`, and never
  flagged or converted for Malayalam/Bengali. The search key folds the
  Devanagari pair so both spellings are findable either way.
- **ZWNJ after a virama** requests the explicit halant form — a visible,
  deliberate shaping choice. It is reported (info) and never removed,
  even with `--strip-stray-zwnj`. The search key folds it.
- **ZWJ after a virama** requests a half-form and is kept, except the six
  Malayalam legacy-chillu sequences (which have an atomic equivalent) and
  Bengali phala position (ITA009).
- **Emoji and other-script contextual joiners** are preserved in audit, fix and
  search keys. The supported Indic/Latin repair model must not silently
  split an emoji ZWJ sequence or change a Persian ZWNJ spelling.
- **Mixed-script words and digit mixing** are report-only: a human decides
  whether they are typos or deliberate.
- **Spacing** fixes are opt-in (`--fix-spacing`) because repeated spaces
  can be deliberate in verse or tabular text.
- **Fix never writes in place** unless `--in-place` is explicit, and always
  emits a per-change offset map (`<file>.offsets.json`) with original/new
  UTF-16 offsets, rule ID, and before/after codepoints, plus the SHA-256
  of the input. `fix` is idempotent.
- **Baseline suppressions expire.** Every suppression needs an `expires`
  date; after it, the finding counts again and the expired entry is listed
  in the report. There is no permanent-silence option.
- **Deterministic and offline.** Sorted directory walks, stable cluster
  ordering, `--as-of` for reproducible baseline evaluation, no network,
  no telemetry, zero runtime dependencies.
