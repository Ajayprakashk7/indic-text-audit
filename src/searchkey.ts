import type { SearchKeyOptions } from "./types.js";
import { fixText } from "./fix.js";
import {
  CHILLU_BY_CONSONANT,
  MALAYALAM_VIRAMA,
  MALAYALAM_AMBIGUOUS_N_RRA,
  MALAYALAM_LEGACY_N_RRA,
  MALAYALAM_STACKED_N_RRA,
  MALAYALAM_EXPLICIT_N_RRA,
  NASAL_VARIANTS,
  ZWJ,
  ZWNJ,
  cpString,
  indicDigit,
  protectedJoiner,
} from "./rules/tables.js";

/**
 * Canonical search key. Deterministic and documented (docs/search-key.md):
 * 1. Safe fixes: NFC, atomic chillu, two-part vowel composition, nukta
 *    decomposition, invisible-junk and stray-ZWJ removal.
 * 2. Malayalam word-final chillu consonant + virama (no joiner) folds to
 *    the atomic chillu. Exact no-joiner legacy na-virama-rra also folds
 *    to the Unicode-recommended stacked representation (source preserved).
 * 3. Devanagari nasal + virama before a homorganic stop folds to anusvara
 *    (all scripts only with foldAnusvaraAllScripts — in Malayalam/Bengali
 *    the nasal conjunct is standard spelling, so folding is opt-in).
 * 4. Remaining Indic/Latin-context ZWJ/ZWNJ are removed except protected
 *    contextual joins, unresolved Malayalam na-virama-ZWJ-rra and its
 *    distinct explicit visible-candrakkala ZWNJ form.
 * 5. Indic digits fold to ASCII digits.
 * 6. Case-fold (lowercase, ß -> ss).
 * 7. Punctuation (incl. danda) folds to a space; whitespace collapses.
 * The key is for indexing/matching only — never display it as text.
 */
export function searchKey(text: string, options: SearchKeyOptions = {}): string {
  let s = fixText(text).text;

  // (2) Exact Unicode-recommended legacy conjunct equivalence for indexing.
  // Never rewrite source bytes in fixText.
  s = s.replaceAll(MALAYALAM_LEGACY_N_RRA, MALAYALAM_STACKED_N_RRA);

  // Word-final chillu without joiner -> atomic, except both protected
  // n-rra sequences (the joiner is part of a medial conjunct context).
  s = s.replace(/[\u0D15\u0D23\u0D28\u0D30\u0D32\u0D33]\u0D4D(?![\p{L}\p{M}])/gu, (match, offset: number) => {
    if (s.startsWith(MALAYALAM_AMBIGUOUS_N_RRA, offset) || s.startsWith(MALAYALAM_EXPLICIT_N_RRA, offset)) return match;
    const consonant = match.codePointAt(0) as number;
    const chillu = CHILLU_BY_CONSONANT.get(consonant);
    return chillu ? cpString(chillu.atomic) : match;
  });
  void MALAYALAM_VIRAMA;

  // (3) nasal + virama -> anusvara
  for (const variant of NASAL_VARIANTS) {
    if (!variant.convertible && !options.foldAnusvaraAllScripts) continue;
    const cps = [...s];
    const out: string[] = [];
    for (let i = 0; i < cps.length; i++) {
      const cp = cps[i].codePointAt(0) as number;
      const next = i + 1 < cps.length ? (cps[i + 1].codePointAt(0) as number) : -1;
      const after = i + 2 < cps.length ? (cps[i + 2].codePointAt(0) as number) : -1;
      const group = next === variant.virama ? variant.groups.find((g) => g.nasal === cp) : undefined;
      if (group && group.stops.includes(after)) {
        out.push(cpString(variant.anusvara));
        i++; // skip virama
      } else {
        out.push(cps[i]);
      }
    }
    s = out.join("");
  }

  // (4) Fold supported-context joiners, preserving emoji, contextual
  // non-Indic joins, and the exact unresolved Malayalam legacy sequence.
  const chars = [...s];
  s = chars.filter((ch, i) => {
    const cp = ch.codePointAt(0);
    if (cp !== ZWJ && cp !== ZWNJ) return true;
    if (protectedJoiner(chars[i-1] ?? "", chars[i+1] ?? "")) return true;
    if (i < 2) return false;
    const span = chars.slice(i-2, i+2).join("");
    return span === MALAYALAM_AMBIGUOUS_N_RRA || span === MALAYALAM_EXPLICIT_N_RRA;
  }).join("");

  // (5) digits
  s = [...s].map((ch) => {
    const d = indicDigit(ch.codePointAt(0) as number);
    return d ? String(d.value) : ch;
  }).join("");

  // (6) case-fold
  s = s.toLowerCase().replace(/ß/g, "ss");

  // (7) punctuation + whitespace
  if (!options.keepPunctuation) {
    s = s.replace(/[\p{P}\u0964\u0965]/gu, " ");
  }
  s = s.replace(/\s+/g, " ").trim();
  return s;
}
