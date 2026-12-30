# Canonical search key

`searchKey(text)` is deterministic and documented here so keys are stable
across versions unless the changelog says otherwise. Keys are for
indexing/matching only — never display a key as text.

Pipeline, in order:

1. **Safe fixes** (the `fix` safe-fix set): NFC, atomic chillu, two-part
   vowel composition (including pairs NFC cannot compose), nukta
   decomposition, invisible-junk and stray-ZWJ removal.
2. **Malayalam word-final chillu without joiner** (consonant + U+0D4D at a
   word boundary) folds to the atomic chillu. The unresolved ITA024
   sequence and explicit visible-candrakkala n-rra below are not word-final
   chillus. Exact no-joiner U+0D28 U+0D4D U+0D31 also folds to the
   Unicode-recommended stacked U+0D7B U+0D4D U+0D31 (ITA025, search only;
   source bytes are preserved).
3. **Devanagari nasal + virama** before a homorganic stop folds to anusvara
   U+0902. Other scripts only with `foldAnusvaraAllScripts`, because in
   Malayalam/Bengali the nasal conjunct is standard spelling and folding it
   by default would over-merge.
4. **Remaining supported-context ZWJ/ZWNJ removed**, so explicit-halant and conjunct
   spellings of the same word find each other. Emoji and non-Indic contextual
   joiners are preserved. The exact ambiguous Malayalam legacy sequence
   U+0D28 U+0D4D U+200D U+0D31 (ITA024) also retains its joiner and is not
   folded to either modern form. Rebuild keys when upgrading; resolve
   the ambiguity from source provenance, not automatic deduplication.
   Exact U+0D28 U+0D4D U+200C U+0D31 requests a visible candrakkala and
   also retains its joiner. Neither it nor ITA024 is equivalent to modern
   side-by-side U+0D7B U+0D31 or stacked U+0D7B U+0D4D U+0D31 for keys.
   This specifically covers n-rra; it is not universal Malayalam
   joiner equivalence.
5. **Indic digits fold to ASCII** (e.g. Malayalam ൨ U+0D68 → `2`).
6. **Case-fold**: lowercase, with ß → ss.
7. **Punctuation folds to a space** (Unicode `\p{P}` plus danda
   U+0964/U+0965), whitespace collapses, ends trim.
   (`keepPunctuation: true` skips the punctuation fold.)

Examples (all pairs produce identical keys):

| Variant A | Variant B | Why |
|---|---|---|
| അവന്‍ (legacy chillu) | അവൻ (atomic) | step 1 |
| क़िला U+0958… | क़िला U+0915 U+093C… | step 1 |
| মেয়ে U+09DF… | মেয়ে U+09AF U+09BC… | step 1 |
| केाना (decomposed ो) | कोना (U+094B) | step 1 |
| सङ्गीत | संगीत | step 3 |
| Year ൨൦൨൬! | year 2026 | steps 5–7 |

Duplicate clustering groups records by this key: same key + different raw
text = **encoding duplicate**; same key + identical raw text = **exact
duplicate**. Records whose key is empty (punctuation/whitespace only) are
ignored.
