/**
 * Unicode tables for Indic encoding variants. All values are codepoints;
 * tests verify the canonical-equivalence claims against String.normalize.
 */

export const ZWJ = 0x200d;
export const ZWNJ = 0x200c;
export const ZWSP = 0x200b;
export const BOM = 0xfeff;
export const SOFT_HYPHEN = 0x00ad;

/** Virama (halant) codepoint per Indic script block. */
export const VIRAMAS = new Set([
  0x094d, // Devanagari
  0x09cd, // Bengali
  0x0a4d, // Gurmukhi
  0x0acd, // Gujarati
  0x0b4d, // Odia
  0x0bcd, // Tamil
  0x0c4d, // Telugu
  0x0ccd, // Kannada
  0x0d4d, // Malayalam
]);

export const MALAYALAM_VIRAMA = 0x0d4d;
export const BENGALI_VIRAMA = 0x09cd;

/** Unicode 17 §12.9, Special Cases Involving rra: this exact legacy
 * sequence may encode a stacked or a side-by-side conjunct. Without
 * provenance it is not safe to choose either representation. */
export const MALAYALAM_AMBIGUOUS_N_RRA = "\u0D28\u0D4D\u200D\u0D31";
export function isAmbiguousMalayalamRra(na: number, virama: number, joiner: number, rra: number): boolean {
  return na === 0x0d28 && virama === MALAYALAM_VIRAMA && joiner === ZWJ && rra === 0x0d31;
}

/** Unicode 17 §12.9 recognizes the exact no-joiner legacy conjunct as
 * equivalent to the modern stacked form. It does not license guessing the
 * ambiguous ZWJ version or conflating a visible candrakkala request. */
export const MALAYALAM_LEGACY_N_RRA = "\u0D28\u0D4D\u0D31";
export const MALAYALAM_STACKED_N_RRA = "\u0D7B\u0D4D\u0D31";
export const MALAYALAM_EXPLICIT_N_RRA = "\u0D28\u0D4D\u200C\u0D31";
export function isLegacyMalayalamRra(na: number, virama: number, rra: number): boolean {
  return na === 0x0d28 && virama === MALAYALAM_VIRAMA && rra === 0x0d31;
}
export function isExplicitMalayalamRra(na: number, virama: number, joiner: number, rra: number): boolean {
  return na === 0x0d28 && virama === MALAYALAM_VIRAMA && joiner === ZWNJ && rra === 0x0d31;
}

/**
 * Malayalam atomic chillu (U+0D7A–U+0D7F) and the legacy encoding
 * consonant + U+0D4D VIRAMA + U+200D ZWJ for the same letter.
 */
export const CHILLU: ReadonlyArray<{ consonant: number; atomic: number; name: string }> = [
  { consonant: 0x0d23, atomic: 0x0d7a, name: "chillu-nn" }, // ണ -> ൺ
  { consonant: 0x0d28, atomic: 0x0d7b, name: "chillu-n" }, //  ന -> ൻ
  { consonant: 0x0d30, atomic: 0x0d7c, name: "chillu-r" }, //  ര -> ർ
  { consonant: 0x0d32, atomic: 0x0d7d, name: "chillu-l" }, //  ല -> ൽ
  { consonant: 0x0d33, atomic: 0x0d7e, name: "chillu-ll" }, // ള -> ൾ
  { consonant: 0x0d15, atomic: 0x0d7f, name: "chillu-k" }, //  ക -> ൿ
];

export const CHILLU_BY_CONSONANT = new Map(CHILLU.map((c) => [c.consonant, c]));
export const ATOMIC_CHILLU = new Set(CHILLU.map((c) => c.atomic));

export interface VowelComposition {
  script: string;
  /** Two codepoints: left part + right part of the vowel sign. */
  decomposed: [number, number];
  composed: number;
  /** True when NFC already composes the pair; false when composition is a manual canonicalisation. */
  nfcComposes: boolean;
}

/**
 * Two-part vowel signs (o / oo / au and short-o) written as two codepoints
 * instead of the single composed sign. Malayalam, Tamil, Bengali and Odia
 * pairs are canonical decompositions, so NFC composes them. Devanagari,
 * Gujarati, Gurmukhi, Telugu and Kannada composed signs have no canonical
 * decomposition, so NFC leaves the two-codepoint sequence untouched and
 * search/dedupe silently miss it — those need the manual table below.
 */
export const TWO_PART_VOWELS: VowelComposition[] = [
  // Malayalam: ൊ ോ ൌ
  { script: "Malayalam", decomposed: [0x0d46, 0x0d3e], composed: 0x0d4a, nfcComposes: true },
  { script: "Malayalam", decomposed: [0x0d47, 0x0d3e], composed: 0x0d4b, nfcComposes: true },
  { script: "Malayalam", decomposed: [0x0d46, 0x0d57], composed: 0x0d4c, nfcComposes: true },
  // Tamil: ொ ோ ௌ
  { script: "Tamil", decomposed: [0x0bc6, 0x0bbe], composed: 0x0bca, nfcComposes: true },
  { script: "Tamil", decomposed: [0x0bc7, 0x0bbe], composed: 0x0bcb, nfcComposes: true },
  { script: "Tamil", decomposed: [0x0bc6, 0x0bd7], composed: 0x0bcc, nfcComposes: true },
  // Bengali: ো ৌ
  { script: "Bengali", decomposed: [0x09c7, 0x09be], composed: 0x09cb, nfcComposes: true },
  { script: "Bengali", decomposed: [0x09c7, 0x09d7], composed: 0x09cc, nfcComposes: true },
  // Odia: ୋ ୌ
  { script: "Odia", decomposed: [0x0b47, 0x0b3e], composed: 0x0b4b, nfcComposes: true },
  { script: "Odia", decomposed: [0x0b47, 0x0b57], composed: 0x0b4c, nfcComposes: true },
  // Telugu: ొ ో ౌ (manual — no canonical decomposition)
  { script: "Telugu", decomposed: [0x0c46, 0x0c3e], composed: 0x0c4a, nfcComposes: false },
  { script: "Telugu", decomposed: [0x0c47, 0x0c3e], composed: 0x0c4b, nfcComposes: false },
  { script: "Telugu", decomposed: [0x0c46, 0x0c57], composed: 0x0c4c, nfcComposes: false },
  // Kannada: ೊ ೋ (manual; ೌ has no two-part spelling via aa-sign, and
  // U+0CC6 U+0CD6 is canonically ೈ, so it is deliberately not mapped)
  { script: "Kannada", decomposed: [0x0cc6, 0x0cbe], composed: 0x0cca, nfcComposes: false },
  { script: "Kannada", decomposed: [0x0cc7, 0x0cbe], composed: 0x0ccb, nfcComposes: false },
  // Devanagari: ॊ ो ौ (manual)
  { script: "Devanagari", decomposed: [0x0946, 0x093e], composed: 0x094a, nfcComposes: false },
  { script: "Devanagari", decomposed: [0x0947, 0x093e], composed: 0x094b, nfcComposes: false },
  { script: "Devanagari", decomposed: [0x0947, 0x0948], composed: 0x094c, nfcComposes: false },
  // Gujarati: ૉ ો ૌ (manual)
  { script: "Gujarati", decomposed: [0x0ac6, 0x0abe], composed: 0x0ac9, nfcComposes: false },
  { script: "Gujarati", decomposed: [0x0ac7, 0x0abe], composed: 0x0acb, nfcComposes: false },
  { script: "Gujarati", decomposed: [0x0ac7, 0x0ac8], composed: 0x0acc, nfcComposes: false },
  // Gurmukhi: ੋ ੌ (manual)
  { script: "Gurmukhi", decomposed: [0x0a47, 0x0a3e], composed: 0x0a4b, nfcComposes: false },
  { script: "Gurmukhi", decomposed: [0x0a47, 0x0a48], composed: 0x0a4c, nfcComposes: false },
];

export interface NuktaForm {
  script: string;
  precomposed: number;
  base: number;
  nukta: number;
}

/**
 * Precomposed nukta letters. These are Unicode composition exclusions:
 * NFC decomposes them (e.g. U+095C -> U+0921 U+093C) and never recomposes,
 * so a corpus mixing the two spellings breaks exact search. The house
 * canonical form is the NFC decomposed sequence; the search key folds both.
 */
export const NUKTA_FORMS: NuktaForm[] = [
  // Devanagari (nukta U+093C)
  { script: "Devanagari", precomposed: 0x0958, base: 0x0915, nukta: 0x093c }, // क़
  { script: "Devanagari", precomposed: 0x0959, base: 0x0916, nukta: 0x093c }, // ख़
  { script: "Devanagari", precomposed: 0x095a, base: 0x0917, nukta: 0x093c }, // ग़
  { script: "Devanagari", precomposed: 0x095b, base: 0x091c, nukta: 0x093c }, // ज़
  { script: "Devanagari", precomposed: 0x095c, base: 0x0921, nukta: 0x093c }, // ड़
  { script: "Devanagari", precomposed: 0x095d, base: 0x0922, nukta: 0x093c }, // ढ़
  { script: "Devanagari", precomposed: 0x095e, base: 0x092b, nukta: 0x093c }, // फ़
  { script: "Devanagari", precomposed: 0x095f, base: 0x092f, nukta: 0x093c }, // य़
  // Bengali (nukta U+09BC): ড় ঢ় য়
  { script: "Bengali", precomposed: 0x09dc, base: 0x09a1, nukta: 0x09bc },
  { script: "Bengali", precomposed: 0x09dd, base: 0x09a2, nukta: 0x09bc },
  { script: "Bengali", precomposed: 0x09df, base: 0x09af, nukta: 0x09bc },
  // Gurmukhi (nukta U+0A3C)
  { script: "Gurmukhi", precomposed: 0x0a33, base: 0x0a32, nukta: 0x0a3c }, // ਲ਼
  { script: "Gurmukhi", precomposed: 0x0a36, base: 0x0a38, nukta: 0x0a3c }, // ਸ਼
  { script: "Gurmukhi", precomposed: 0x0a59, base: 0x0a16, nukta: 0x0a3c }, // ਖ਼
  { script: "Gurmukhi", precomposed: 0x0a5a, base: 0x0a17, nukta: 0x0a3c }, // ਗ਼
  { script: "Gurmukhi", precomposed: 0x0a5b, base: 0x0a1c, nukta: 0x0a3c }, // ਜ਼
  { script: "Gurmukhi", precomposed: 0x0a5e, base: 0x0a2b, nukta: 0x0a3c }, // ਫ਼
  // Odia (nukta U+0B3C): ଡ଼ ଢ଼
  { script: "Odia", precomposed: 0x0b5c, base: 0x0b21, nukta: 0x0b3c },
  { script: "Odia", precomposed: 0x0b5d, base: 0x0b22, nukta: 0x0b3c },
];

export const NUKTA_BY_PRECOMPOSED = new Map(NUKTA_FORMS.map((n) => [n.precomposed, n]));

/**
 * Homorganic nasal + virama before a stop consonant, per script.
 * Only Devanagari treats anusvara as the preferred modern spelling;
 * in Malayalam/Bengali/etc. the nasal conjunct is standard orthography,
 * so those are reported as information only and never auto-converted.
 */
export interface NasalVariant {
  script: string;
  anusvara: number;
  virama: number;
  /** nasal codepoint -> set of following stop consonants it is homorganic with */
  groups: Array<{ nasal: number; stops: number[] }>;
  /** Whether policy conversion to anusvara is offered. */
  convertible: boolean;
}

function stops(start: number): number[] {
  return [start, start + 1, start + 2, start + 3];
}

export const NASAL_VARIANTS: NasalVariant[] = [
  {
    script: "Devanagari",
    anusvara: 0x0902,
    virama: 0x094d,
    convertible: true,
    groups: [
      { nasal: 0x0919, stops: stops(0x0915) }, // ङ before क ख ग घ
      { nasal: 0x091e, stops: stops(0x091a) }, // ञ before च छ ज झ
      { nasal: 0x0923, stops: stops(0x091f) }, // ण before ट ठ ड ढ
      { nasal: 0x0928, stops: stops(0x0924) }, // न before त थ द ध
      { nasal: 0x092e, stops: stops(0x092a) }, // म before प फ ब भ
    ],
  },
  {
    script: "Malayalam",
    anusvara: 0x0d02,
    virama: 0x0d4d,
    convertible: false,
    groups: [
      { nasal: 0x0d19, stops: stops(0x0d15) },
      { nasal: 0x0d1e, stops: stops(0x0d1a) },
      { nasal: 0x0d23, stops: stops(0x0d1f) },
      { nasal: 0x0d28, stops: stops(0x0d24) },
      { nasal: 0x0d2e, stops: stops(0x0d2a) },
    ],
  },
  {
    script: "Bengali",
    anusvara: 0x0982,
    virama: 0x09cd,
    convertible: false,
    groups: [
      { nasal: 0x0999, stops: stops(0x0995) },
      { nasal: 0x099e, stops: stops(0x099a) },
      { nasal: 0x09a3, stops: stops(0x099f) },
      { nasal: 0x09a8, stops: stops(0x09a4) },
      { nasal: 0x09ae, stops: stops(0x09aa) },
    ],
  },
];

/** Script blocks used for mixed-script and digit detection. */
export interface ScriptBlock {
  name: string;
  start: number;
  end: number;
  digitStart?: number; // codepoint of digit zero, when the block has decimal digits
}

export const SCRIPT_BLOCKS: ScriptBlock[] = [
  { name: "Devanagari", start: 0x0900, end: 0x097f, digitStart: 0x0966 },
  { name: "Bengali", start: 0x0980, end: 0x09ff, digitStart: 0x09e6 },
  { name: "Gurmukhi", start: 0x0a00, end: 0x0a7f, digitStart: 0x0a66 },
  { name: "Gujarati", start: 0x0a80, end: 0x0aff, digitStart: 0x0ae6 },
  { name: "Odia", start: 0x0b00, end: 0x0b7f, digitStart: 0x0b66 },
  { name: "Tamil", start: 0x0b80, end: 0x0bff, digitStart: 0x0be6 },
  { name: "Telugu", start: 0x0c00, end: 0x0c7f, digitStart: 0x0c66 },
  { name: "Kannada", start: 0x0c80, end: 0x0cff, digitStart: 0x0ce6 },
  { name: "Malayalam", start: 0x0d00, end: 0x0d7f, digitStart: 0x0d66 },
];

export function scriptOf(cp: number): string | null {
  for (const b of SCRIPT_BLOCKS) if (cp >= b.start && cp <= b.end) return b.name;
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f)) return "Latin";
  return null;
}

/** Indic digit value 0-9 and its script, or null. */
export function indicDigit(cp: number): { script: string; value: number } | null {
  for (const b of SCRIPT_BLOCKS) {
    if (b.digitStart !== undefined && cp >= b.digitStart && cp <= b.digitStart + 9) {
      return { script: b.name, value: cp - b.digitStart };
    }
  }
  return null;
}

export const BIDI_CONTROLS = new Set([
  0x202a, 0x202b, 0x202c, 0x202d, 0x202e, // embeddings / overrides / pop
  0x2066, 0x2067, 0x2068, 0x2069, // isolates / pop isolate
]);
export const BIDI_MARKS = new Set([0x200e, 0x200f, 0x061c]); // LRM, RLM, ALM

/** Context outside the supported Indic/Latin repair model is protected.
 * Emoji joiners (including skin tones and variation selectors) and contextual
 * joins in other scripts may be meaningful; never normalize them as junk. */
export function protectedJoiner(previous: string, next: string): boolean {
  return [previous, next].some(ch => {
    if (!ch) return false;
    if (/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Variation_Selector}]/u.test(ch)) return true;
    return /[\p{L}\p{M}]/u.test(ch) && scriptOf(ch.codePointAt(0)!) === null;
  });
}

export function codepointDump(text: string): string {
  if (text.length === 0) return "(empty)";
  return [...text]
    .map((ch) => "U+" + (ch.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, "0"))
    .join(" ");
}

export function cpString(...cps: number[]): string {
  return String.fromCodePoint(...cps);
}
