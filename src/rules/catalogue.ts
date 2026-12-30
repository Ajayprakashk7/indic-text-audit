import type { RuleInfo } from "../types.js";

/**
 * The rule catalogue. Severity is the default; a few rules raise/lower it
 * per instance (noted in the explanation). Fix classes:
 * - safe-fix: canonical-equivalent or invisible-junk removal; applied by `fix`.
 * - policy-fix: applied only when the matching policy flag is set.
 * - report-only: never changed by `fix`; a human decides.
 */
export const RULES: RuleInfo[] = [
  {
    id: "ITA001", name: "non-nfc", severity: "warning", fixClass: "safe-fix",
    scripts: "all", codepoints: "any sequence whose NFC form differs",
    explanation: "Text is not in Unicode Normalization Form C. The same visible text then has two byte forms and exact search, dedupe and sorting disagree. Fix applies NFC (after the more specific Indic rules, so their changes are attributed precisely).",
  },
  {
    id: "ITA002", name: "malayalam-legacy-chillu", severity: "error", fixClass: "safe-fix",
    scripts: "Malayalam", codepoints: "U+0D23/U+0D28/U+0D30/U+0D32/U+0D33/U+0D15 + U+0D4D + U+200D -> U+0D7A–U+0D7F",
    explanation: "Legacy chillu encoding (consonant + virama + ZWJ) instead of an atomic chillu. Fix rewrites ordinary recognized sequences to the atomic chillu; ambiguous na + virama + ZWJ + rra is handled separately by ITA024.",
  },
  {
    id: "ITA003", name: "malayalam-chillu-stray-joiner", severity: "error", fixClass: "safe-fix",
    scripts: "Malayalam", codepoints: "U+0D7A–U+0D7F followed by U+200D/U+200C",
    explanation: "Atomic chillu followed by a stray ZWJ/ZWNJ (a leftover from legacy-encoding conversion). The joiner is invisible and breaks matching. Fix removes it.",
  },
  {
    id: "ITA004", name: "malayalam-legacy-chillu-like", severity: "warning", fixClass: "report-only",
    scripts: "Malayalam", codepoints: "other consonant + U+0D4D + U+200D",
    explanation: "Consonant + virama + ZWJ for a consonant that has no atomic chillu (only six do). This is a deliberate explicit-chillu/half-form spelling; there is no canonical replacement, so it is reported and never rewritten.",
  },
  {
    id: "ITA005", name: "two-part-vowel-decomposed", severity: "error", fixClass: "safe-fix",
    scripts: "Malayalam, Tamil, Telugu, Kannada, Devanagari, Bengali, Gujarati, Gurmukhi, Odia",
    codepoints: "e.g. U+0D46 U+0D3E -> U+0D4A; U+0947 U+093E -> U+094B; U+0C46 U+0C3E -> U+0C4A (full table in docs/rules.md)",
    explanation: "Two-part vowel sign (o/oo/au) stored as two codepoints instead of the composed sign. NFC composes Malayalam/Tamil/Bengali/Odia pairs but not Devanagari/Gujarati/Gurmukhi/Telugu/Kannada, so NFC alone does not fix this. Fix composes.",
  },
  {
    id: "ITA006", name: "nukta-precomposed", severity: "error", fixClass: "safe-fix",
    scripts: "Devanagari, Gurmukhi, Odia", codepoints: "U+0958–U+095F, U+0A33, U+0A36, U+0A59–U+0A5B, U+0A5E, U+0B5C–U+0B5D",
    explanation: "Precomposed nukta letter (e.g. ड़ U+095C) where the NFC canonical form is base + nukta (U+0921 U+093C). These are composition exclusions, so mixing the two spellings survives NFC and breaks search. Fix decomposes to the NFC form; the search key folds both.",
  },
  {
    id: "ITA007", name: "bengali-nukta-precomposed", severity: "error", fixClass: "safe-fix",
    scripts: "Bengali", codepoints: "U+09DC (ড়), U+09DD (ঢ়), U+09DF (য়) -> base + U+09BC",
    explanation: "Bengali ড়/ঢ়/য় stored as the single precomposed codepoint instead of base + U+09BC nukta (the NFC form). Keyboards and PDFs disagree on this, so corpora mix both. Fix decomposes; the search key folds both.",
  },
  {
    id: "ITA008", name: "anusvara-nasal-variant", severity: "warning", fixClass: "policy-fix",
    scripts: "Devanagari",
    codepoints: "e.g. U+0919 U+094D before U+0915–U+0918 vs U+0902",
    explanation: "Explicit homorganic nasal + virama before a stop consonant where anusvara is the alternative spelling (सङ्गीत vs संगीत). In Devanagari this is a house-style choice: reported by default, converted only with --anusvara. In Malayalam/Bengali the nasal conjunct is standard orthography, so it is deliberately not flagged there (search-key folding for those scripts is opt-in). The search key folds the Devanagari pair either way.",
  },
  {
    id: "ITA009", name: "bengali-phala-joiner", severity: "warning", fixClass: "policy-fix",
    scripts: "Bengali", codepoints: "U+09CD + U+200D/U+200C + U+09AF (য-ফলা) or U+09B0 (র-ফলা)",
    explanation: "Joiner inserted between virama and য/র in a ya-phala/ra-phala conjunct. It changes shaping (explicit vs ligated form) and breaks matching against the plain conjunct. Reported; removed only with --strip-stray-zwnj for ZWNJ (ZWJ here is removed as stray). Meaning-bearing shaping is never silently changed.",
  },
  {
    id: "ITA010", name: "stray-zwj", severity: "warning", fixClass: "safe-fix",
    scripts: "all", codepoints: "U+200D not after a virama",
    explanation: "Zero Width Joiner that does not follow a virama, so it requests no conjunct/half-form and is invisible junk from copy-paste. Fix removes it only in supported script context. Emoji and contextual other-script joins are preserved. ZWJ after a virama is legitimate and is not flagged here (see ITA002/ITA004).",
  },
  {
    id: "ITA011", name: "zwnj-after-virama", severity: "info", fixClass: "report-only",
    scripts: "all Indic", codepoints: "virama + U+200C",
    explanation: "ZWNJ after a virama requests the explicit halant form instead of a conjunct. That is a deliberate, visible shaping choice, so it is reported for awareness and never removed by fix. The search key generally folds it; the exact Malayalam visible-candrakkala n-rra sequence is preserved as distinct.",
  },
  {
    id: "ITA012", name: "stray-zwnj", severity: "warning", fixClass: "policy-fix",
    scripts: "all", codepoints: "U+200C not after a virama",
    explanation: "Zero Width Non-Joiner outside the virama context. It can be deliberate (blocking a ligature) or copy-paste junk, so fix removes it only with --strip-stray-zwnj.",
  },
  {
    id: "ITA013", name: "zwsp", severity: "warning", fixClass: "safe-fix",
    scripts: "all", codepoints: "U+200B",
    explanation: "Zero Width Space. Sometimes a deliberate line-break hint, usually PDF/CMS junk; either way it breaks word matching. Fix removes it (opt out with --keep-zwsp).",
  },
  {
    id: "ITA014", name: "bom", severity: "error", fixClass: "safe-fix",
    scripts: "all", codepoints: "U+FEFF",
    explanation: "Byte Order Mark / zero-width no-break space inside text (error), or at the very start of a field/file (warning). Fix removes it.",
  },
  {
    id: "ITA015", name: "soft-hyphen", severity: "warning", fixClass: "safe-fix",
    scripts: "all", codepoints: "U+00AD",
    explanation: "Soft hyphen, typically extracted from justified PDF text. Invisible unless a line breaks there; breaks matching. Fix removes it.",
  },
  {
    id: "ITA016", name: "bidi-control", severity: "error", fixClass: "safe-fix",
    scripts: "all", codepoints: "U+202A–U+202E, U+2066–U+2069",
    explanation: "Bidirectional embedding/override/isolate controls. In Indic corpora these are almost always paste junk and are a known text-spoofing vector. Fix removes them.",
  },
  {
    id: "ITA017", name: "bidi-mark", severity: "info", fixClass: "report-only",
    scripts: "all", codepoints: "U+200E, U+200F, U+061C",
    explanation: "LRM/RLM/ALM directional marks. Can be legitimate around embedded numbers or Latin text, so they are reported and kept.",
  },
  {
    id: "ITA018", name: "mixed-script-word", severity: "warning", fixClass: "report-only",
    scripts: "Indic + Latin, or two Indic scripts", codepoints: "letters from 2+ scripts in one whitespace-delimited token",
    explanation: "A single word contains letters from more than one script — the classic case is a Latin lookalike typed inside an Indic word (or the reverse), which breaks search and tokenisation. Legitimate code-switching inside one token is rare; a human decides. Never auto-fixed.",
  },
  {
    id: "ITA019", name: "digit-mixing", severity: "info", fixClass: "report-only",
    scripts: "all Indic", codepoints: "Indic digits (e.g. U+0D66–U+0D6F) and ASCII 0-9 in one token",
    explanation: "Indic-script digits and ASCII digits mixed in one token (or digits from two Indic scripts). Usually a data-entry inconsistency. Reported only; the search key folds Indic digits to ASCII.",
  },
  {
    id: "ITA020", name: "double-space", severity: "info", fixClass: "policy-fix",
    scripts: "all", codepoints: "two or more consecutive U+0020",
    explanation: "Repeated spaces. Harmless for display, noisy for dedupe. Collapsed only with --fix-spacing; the search key always normalises whitespace.",
  },
  {
    id: "ITA021", name: "punctuation-spacing", severity: "info", fixClass: "policy-fix",
    scripts: "all", codepoints: "space before . , ! ? ; : or danda U+0964/U+0965",
    explanation: "Space before punctuation, common in PDF extraction. Removed only with --fix-spacing.",
  },
  {
    id: "ITA022", name: "control-character", severity: "error", fixClass: "safe-fix",
    scripts: "all", codepoints: "C0 controls except tab/newline/CR, and U+007F",
    explanation: "Raw control characters in text fields. Fix removes them.",
  },
  {
    id: "ITA023", name: "malayalam-chillu-no-joiner", severity: "info", fixClass: "report-only",
    scripts: "Malayalam", codepoints: "U+0D15/U+0D23/U+0D28/U+0D30/U+0D32/U+0D33 + U+0D4D at a word boundary",
    explanation: "Chillu consonant + virama with no ZWJ at the end of a word, where the atomic chillu (U+0D7A–U+0D7F) is the usual spelling. It renders as a chillu in most fonts but does not match atomic text. Reported only (rewriting could affect deliberate explicit-halant styles); the search key folds it to the atomic chillu. Excludes the documented medial ambiguous and explicit visible-candrakkala n-rra sequences.",
  },
  {
    id: "ITA024", name: "malayalam-ambiguous-legacy-rra", severity: "error", fixClass: "report-only",
    scripts: "Malayalam", codepoints: "U+0D28 U+0D4D U+200D U+0D31",
    explanation: "Unicode 17 section 12.9 identifies this legacy sequence as ambiguous between stacked and side-by-side Malayalam forms. Review the original source; neither fixing nor search-key matching silently resolves it.",
  },
  {
    id: "ITA025", name: "malayalam-legacy-stacked-rra", severity: "info", fixClass: "report-only",
    scripts: "Malayalam", codepoints: "U+0D28 U+0D4D U+0D31 equivalent to U+0D7B U+0D4D U+0D31 for search",
    explanation: "Unicode 17 section 12.9 identifies the no-joiner legacy conjunct as equivalent to the modern stacked representation. The search key folds it; fix preserves the original spelling and offsets. Distinct ZWJ and explicit ZWNJ forms are not folded to it.",
  },
];

export const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]));
