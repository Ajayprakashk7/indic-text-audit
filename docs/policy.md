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
  even with `--strip-stray-zwnj`. The search key generally folds it, except
  the exact visible-candrakkala Malayalam n-rra form below.
- **ZWJ after a virama** requests a half-form and is kept, except the six
  ordinary Malayalam legacy-chillu sequences (which have an atomic equivalent;
  ITA024 is excluded) and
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

### Ambiguous legacy Malayalam rra

The exact legacy sequence U+0D28 U+0D4D U+200D U+0D31 is reported
as ITA024 (error, report-only) and preserved, per [Unicode 17 section 12.9](https://unicode.org/versions/Unicode17.0.0/core-spec/chapter-12/).
It may denote either the stacked or side-by-side form. No policy
option guesses the original meaning; review its source. This is not a
canonical-normalization equivalence. Its search key remains distinct from
both known interpretations. This finding still fails the default error gate
until reviewed; it is not automatically fixed.


### Neighboring n-rra forms

Unicode 17 §12.9.3 describes U+200C after a Malayalam virama between
consonants as a visible candrakkala request. For n-rra (U+0D28 U+0D4D
U+200C U+0D31), the audit retains only the informative ITA011 notice;
fix and search preserve all four codepoints. This is not a word boundary.
Unicode 17 §12.9 also recognizes no-joiner U+0D28 U+0D4D U+0D31 as a
legacy representation equivalent to modern U+0D7B U+0D4D U+0D31.
ITA025 reports this fact as information, and search folds it to the modern
stacked form; fix deliberately leaves the source bytes unchanged.
This narrow compatibility policy is not NFC equivalence and does not
establish equivalent behavior for every Malayalam joiner/conjunct.
