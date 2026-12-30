# Rule catalogue

Severity is the default; ITA014 (BOM) is a warning at the start of a text and
an error mid-text. Fix classes: **safe-fix** (applied by `fix`),
**policy-fix** (only with the named flag), **report-only** (never rewritten).
Run `node dist/cli.js rules` for the same catalogue from the binary.

## Malayalam chillu

| Atomic | Legacy encoding | Name |
|---|---|---|
| U+0D7A ൺ | U+0D23 U+0D4D U+200D | chillu-nn |
| U+0D7B ൻ | U+0D28 U+0D4D U+200D | chillu-n |
| U+0D7C ർ | U+0D30 U+0D4D U+200D | chillu-r |
| U+0D7D ൽ | U+0D32 U+0D4D U+200D | chillu-l |
| U+0D7E ൾ | U+0D33 U+0D4D U+200D | chillu-ll |
| U+0D7F ൿ | U+0D15 U+0D4D U+200D | chillu-k |

- **ITA002** ordinary legacy chillu (error, safe-fix): rewritten to the atomic chillu, except the ambiguous sequence covered by ITA024.
- **ITA003** atomic chillu + stray ZWJ/ZWNJ (error, safe-fix): joiner removed.
- **ITA004** other consonant + virama + ZWJ (warning, report-only): no atomic
  equivalent exists; this is a deliberate explicit half-form.
- **ITA023** chillu consonant + virama at a word boundary, no ZWJ (info,
  report-only): renders as a chillu but does not match atomic text; the
  search key folds it.
- **ITA024** ambiguous legacy na + virama + ZWJ + rra (error,
  report-only): U+0D28 U+0D4D U+200D U+0D31 may represent either the
  stacked U+0D7B U+0D4D U+0D31 or side-by-side U+0D7B U+0D31 form.
  As explained in [Unicode 17, section 12.9, Special Cases Involving rra](https://unicode.org/versions/Unicode17.0.0/core-spec/chapter-12/),
  the correct interpretation depends on source provenance. Both fix and
  search key retain this exact ambiguous sequence; a human must resolve it.
- **ITA025** no-joiner legacy na + virama + rra (info, report-only):
  U+0D28 U+0D4D U+0D31 is equivalent for search to U+0D7B U+0D4D U+0D31
  per the same Unicode section. The source spelling is unchanged by fix.
- **ITA011** remains an informational notice on the visible-candrakkala
  n-rra choice U+0D28 U+0D4D U+200C U+0D31. It is not a word-final chillu
  (ITA023); the source and search key retain this exact sequence, so it
  does not merge with the four other forms.

## Two-part vowel signs (ITA005, error, safe-fix)

Stored as left-part + right-part instead of the composed sign. NFC composes
the Malayalam/Tamil/Bengali/Odia pairs (they are canonical decompositions)
but **not** the Devanagari/Gujarati/Gurmukhi/Telugu/Kannada pairs, which is
why this rule exists beyond ITA001.

| Script | Decomposed | Composed | NFC composes? |
|---|---|---|---|
| Malayalam | U+0D46 U+0D3E / U+0D47 U+0D3E / U+0D46 U+0D57 | U+0D4A / U+0D4B / U+0D4C | yes |
| Tamil | U+0BC6 U+0BBE / U+0BC7 U+0BBE / U+0BC6 U+0BD7 | U+0BCA / U+0BCB / U+0BCC | yes |
| Bengali | U+09C7 U+09BE / U+09C7 U+09D7 | U+09CB / U+09CC | yes |
| Odia | U+0B47 U+0B3E / U+0B47 U+0B57 | U+0B4B / U+0B4C | yes |
| Telugu | U+0C46 U+0C3E / U+0C47 U+0C3E / U+0C46 U+0C57 | U+0C4A / U+0C4B / U+0C4C | **no** |
| Kannada | U+0CC6 U+0CBE / U+0CC7 U+0CBE | U+0CCA / U+0CCB | **no** |
| Devanagari | U+0946 U+093E / U+0947 U+093E / U+0947 U+0948 | U+094A / U+094B / U+094C | **no** |
| Gujarati | U+0AC6 U+0ABE / U+0AC7 U+0ABE / U+0AC7 U+0AC8 | U+0AC9 / U+0ACB / U+0ACC | **no** |
| Gurmukhi | U+0A47 U+0A3E / U+0A47 U+0A48 | U+0A4B / U+0A4C | **no** |

Kannada ೌ (U+0CCC) has no aa-sign two-part spelling, and
U+0CC6 U+0CD6 is canonically ೈ (U+0CC8), so it is deliberately not mapped.

## Nukta (ITA006 / ITA007, error, safe-fix)

Precomposed nukta letters are Unicode composition exclusions: NFC decomposes
them and never recomposes, so mixed corpora survive NFC. House canonical
form is the NFC decomposed sequence; the search key folds both.

- Devanagari U+0958–U+095F → base + U+093C (क़ ख़ ग़ ज़ ड़ ढ़ फ़ य़)
- Bengali U+09DC ড়, U+09DD ঢ়, U+09DF য় → base + U+09BC (ITA007)
- Gurmukhi U+0A33, U+0A36, U+0A59–U+0A5B, U+0A5E → base + U+0A3C
- Odia U+0B5C, U+0B5D → base + U+0B3C

## Anusvara vs nasal+virama (ITA008, warning, policy-fix)

Devanagari explicit homorganic nasal + virama before a stop
(ङ्/ञ्/ण्/न्/म् + stop) vs anusvara U+0902 (सङ्गीत vs संगीत). Reported by
default; converted only with `--anusvara`. In Malayalam/Bengali the nasal
conjunct is standard orthography, so it is not flagged there at all.
The search key folds the Devanagari pair regardless.

## Bengali phala joiners (ITA009, warning, policy-fix)

Virama + ZWJ/ZWNJ + য (ya-phala) or র (ra-phala). ZWJ is removed as stray
shaping junk; ZWNJ only with `--strip-stray-zwnj`, because it requests the
explicit form.

## Invisible characters

| Rule | Codepoints | Severity | Fix |
|---|---|---|---|
| ITA010 stray ZWJ | U+200D not after virama | warning | remove |
| ITA011 ZWNJ after virama | virama + U+200C | info | report-only (explicit halant) |
| ITA012 stray ZWNJ | U+200C not after virama | warning | `--strip-stray-zwnj` |
| ITA013 ZWSP | U+200B | warning | remove (`--keep-zwsp` opts out) |
| ITA014 BOM | U+FEFF | warning at start, error mid-text | remove |
| ITA015 soft hyphen | U+00AD | warning | remove |
| ITA016 bidi controls | U+202A–U+202E, U+2066–U+2069 | error | remove |
| ITA017 bidi marks | U+200E, U+200F, U+061C | info | report-only |
| ITA022 control characters | C0 except tab/newline/CR, U+007F | error | remove |

## Token-level rules (report-only unless noted)

- **ITA018 mixed-script word** (warning): letters from 2+ scripts in one
  token — e.g. a Latin lookalike inside an Indic word.
- **ITA019 digit mixing** (info): Indic digits and ASCII digits (or two
  Indic digit sets) in one token.
- **ITA020 double space** (info, `--fix-spacing`): repeated U+0020.
- **ITA021 punctuation spacing** (info, `--fix-spacing`): space before
  `. , ! ? ; :` or danda U+0964/U+0965.
- **ITA001 non-NFC** (warning, safe-fix): anything else whose NFC form
  differs, attributed after the specific Indic rules above.
