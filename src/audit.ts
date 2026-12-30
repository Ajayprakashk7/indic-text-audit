import type { AuditResult, Finding, Severity } from "./types.js";
import { RULE_BY_ID } from "./rules/catalogue.js";
import {
  ATOMIC_CHILLU,
  BENGALI_VIRAMA,
  BIDI_CONTROLS,
  BIDI_MARKS,
  BOM,
  CHILLU_BY_CONSONANT,
  MALAYALAM_VIRAMA,
  NASAL_VARIANTS,
  NUKTA_BY_PRECOMPOSED,
  SOFT_HYPHEN,
  TWO_PART_VOWELS,
  VIRAMAS,
  ZWJ,
  ZWNJ,
  ZWSP,
  codepointDump,
  indicDigit,
  protectedJoiner,
  isAmbiguousMalayalamRra,
  isLegacyMalayalamRra,
  isExplicitMalayalamRra,
  scriptOf,
} from "./rules/tables.js";

interface Cp {
  cp: number;
  offset: number; // UTF-16 offset
  ch: string;
}

export function toCodepoints(text: string): Cp[] {
  const out: Cp[] = [];
  let offset = 0;
  for (const ch of text) {
    out.push({ cp: ch.codePointAt(0) as number, offset, ch });
    offset += ch.length;
  }
  return out;
}

function excerpt(text: string, offset: number, length: number): string {
  const start = Math.max(0, offset - 12);
  const end = Math.min(text.length, offset + length + 12);
  const slice = text.slice(start, end).replace(/\s+/g, " ");
  return (start > 0 ? "…" : "") + slice + (end < text.length ? "…" : "");
}

const VOWEL_BY_PAIR = new Map(TWO_PART_VOWELS.map((v) => [`${v.decomposed[0]},${v.decomposed[1]}`, v]));

/** Audit one string. Returns every finding, in offset order. */
export function auditText(text: string): AuditResult {
  const cps = toCodepoints(text);
  const findings: Finding[] = [];
  const push = (
    ruleId: string,
    startIdx: number,
    endIdx: number, // exclusive, in codepoint indexes
    message: string,
    severityOverride?: Severity,
  ) => {
    const rule = RULE_BY_ID.get(ruleId);
    if (!rule || startIdx >= cps.length) return;
    const first = cps[startIdx];
    const last = cps[Math.min(endIdx - 1, cps.length - 1)];
    const length = last.offset + last.ch.length - first.offset;
    const match = text.slice(first.offset, first.offset + length);
    findings.push({
      ruleId,
      severity: severityOverride ?? rule.severity,
      fixClass: rule.fixClass,
      offset: first.offset,
      length,
      match,
      codepoints: codepointDump(match),
      excerpt: excerpt(text, first.offset, length),
      message,
    });
  };

  const at = (i: number): number => (i >= 0 && i < cps.length ? cps[i].cp : -1);
  const isWordBoundaryAfter = (i: number): boolean => {
    // i is the index just past the sequence; boundary if end or non-letter/mark
    if (i >= cps.length) return true;
    return !/[\p{L}\p{M}]/u.test(cps[i].ch);
  };

  for (let i = 0; i < cps.length; i++) {
    const cp = cps[i].cp;
    const prev = at(i - 1);
    const next = at(i + 1);

    // The legacy na + virama + ZWJ + rra is inherently ambiguous.
    // Report the exact span and do not label its prefix as a safe fix.
    if (isAmbiguousMalayalamRra(cp, next, at(i + 2), at(i + 3))) {
      push("ITA024", i, i + 4,
        "Ambiguous legacy Malayalam na + virama + ZWJ + rra: may encode a stacked or side-by-side form. Preserve the sequence and review its source.");
      i += 2;
      continue;
    }

    // The no-joiner legacy conjunct has a documented unambiguous modern
    // equivalent for indexing, but source bytes remain archival evidence.
    if (isLegacyMalayalamRra(cp, next, at(i + 2))) {
      push("ITA025", i, i + 3,
        "Legacy Malayalam na + virama + rra is search-equivalent to the modern stacked chillu-n + virama + rra. Original spelling retained.");
      i += 1;
      continue;
    }
    // A visible candrakkala request is not a word-final bare chillu.
    // Continue through its virama and ZWNJ so the ordinary ITA011 notice
    // is still emitted at the explicit joiner.
    if (isExplicitMalayalamRra(cp, next, at(i + 2), at(i + 3))) continue;

    // Malayalam legacy chillu: consonant + virama + ZWJ
    const chillu = CHILLU_BY_CONSONANT.get(cp);
    if (chillu && next === MALAYALAM_VIRAMA && at(i + 2) === ZWJ) {
      push("ITA002", i, i + 3,
        `Legacy chillu (${chillu.name}) encoded as consonant + virama + ZWJ; atomic form is U+${chillu.atomic.toString(16).toUpperCase().padStart(4, "0")}.`);
      i += 2;
      continue;
    }
    // Malayalam chillu consonant + virama at word boundary, no joiner
    if (chillu && next === MALAYALAM_VIRAMA && isWordBoundaryAfter(i + 2)) {
      push("ITA023", i, i + 2,
        `Word-final ${chillu.name} spelled consonant + virama without ZWJ; atomic chillu U+${chillu.atomic.toString(16).toUpperCase().padStart(4, "0")} is the usual form.`);
      i += 1;
      continue;
    }
    // Atomic chillu + stray joiner
    if (ATOMIC_CHILLU.has(cp) && (next === ZWJ || next === ZWNJ)) {
      push("ITA003", i, i + 2, "Atomic chillu followed by a stray joiner.");
      i += 1;
      continue;
    }
    // Legacy chillu-like for other Malayalam consonants
    if (cp >= 0x0d15 && cp <= 0x0d3a && !chillu && next === MALAYALAM_VIRAMA && at(i + 2) === ZWJ) {
      push("ITA004", i, i + 3,
        "Consonant + virama + ZWJ with no atomic chillu equivalent; explicit half-form spelling, kept as-is.");
      i += 2;
      continue;
    }
    // Two-part vowel sign decomposed
    const vowel = VOWEL_BY_PAIR.get(`${cp},${next}`);
    if (vowel) {
      push("ITA005", i, i + 2,
        `${vowel.script} two-part vowel sign stored decomposed; composed form is U+${vowel.composed.toString(16).toUpperCase().padStart(4, "0")}${vowel.nfcComposes ? " (NFC composes this pair)" : " (NFC does not compose this pair)"}.`);
      i += 1;
      continue;
    }
    // Nukta precomposed
    const nukta = NUKTA_BY_PRECOMPOSED.get(cp);
    if (nukta) {
      push(nukta.script === "Bengali" ? "ITA007" : "ITA006", i, i + 1,
        `${nukta.script} precomposed nukta letter; NFC canonical form is U+${nukta.base.toString(16).toUpperCase().padStart(4, "0")} U+${nukta.nukta.toString(16).toUpperCase().padStart(4, "0")}.`);
      continue;
    }
    // Anusvara vs nasal+virama
    let nasalHandled = false;
    for (const variant of NASAL_VARIANTS) {
      // Only Devanagari is audited: in Malayalam/Bengali the nasal conjunct
      // is standard orthography, so flagging it would be pure noise. Those
      // scripts remain in the table for opt-in search-key folding.
      if (!variant.convertible) continue;
      if (next !== variant.virama) continue;
      const group = variant.groups.find((g) => g.nasal === cp);
      if (group && group.stops.includes(at(i + 2))) {
        if (variant.convertible) {
          push("ITA008", i, i + 2,
            `${variant.script} nasal + virama before a homorganic stop; anusvara U+${variant.anusvara.toString(16).toUpperCase().padStart(4, "0")} is the alternative spelling (policy choice).`);
        } else {
          push("ITA008", i, i + 2,
            `${variant.script} nasal + virama before a homorganic stop. This is standard ${variant.script} orthography (anusvara substitution is not applied); noted because search keys from other scripts may fold it.`,
            "info");
        }
        nasalHandled = true;
        break;
      }
    }
    if (nasalHandled) { i += 1; continue; }

    // Bengali ya-phala / ra-phala joiner: virama + joiner + য/র
    if (cp === BENGALI_VIRAMA && (next === ZWJ || next === ZWNJ) && (at(i + 2) === 0x09af || at(i + 2) === 0x09b0)) {
      push("ITA009", i, i + 3,
        `Joiner inside Bengali ${at(i + 2) === 0x09af ? "ya-phala" : "ra-phala"} conjunct (virama + joiner + ${at(i + 2) === 0x09af ? "য" : "র"}).`);
      i += 2;
      continue;
    }

    // Joiners / invisible characters
    if (cp === ZWJ) {
      if (!VIRAMAS.has(prev) && !protectedJoiner(cps[i-1]?.ch ?? "", cps[i+1]?.ch ?? "")) push("ITA010", i, i + 1, "Stray ZWJ (not after a virama).");
      // ZWJ after virama: legitimate half-form request; chillu cases handled above.
      continue;
    }
    if (cp === ZWNJ) {
      if (VIRAMAS.has(prev)) push("ITA011", i, i + 1, "ZWNJ after virama: explicit halant form, kept.");
      else if (!protectedJoiner(cps[i-1]?.ch ?? "", cps[i+1]?.ch ?? "")) push("ITA012", i, i + 1, "Stray ZWNJ (not after a virama).");
      continue;
    }
    if (cp === ZWSP) { push("ITA013", i, i + 1, "Zero Width Space."); continue; }
    if (cp === BOM) {
      push("ITA014", i, i + 1,
        i === 0 ? "Byte Order Mark at the start of the text." : "Byte Order Mark / ZWNBSP inside text.",
        i === 0 ? "warning" : "error");
      continue;
    }
    if (cp === SOFT_HYPHEN) { push("ITA015", i, i + 1, "Soft hyphen."); continue; }
    if (BIDI_CONTROLS.has(cp)) { push("ITA016", i, i + 1, "Bidirectional control character."); continue; }
    if (BIDI_MARKS.has(cp)) { push("ITA017", i, i + 1, "Directional mark (LRM/RLM/ALM), kept."); continue; }
    if ((cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) || cp === 0x7f) {
      push("ITA022", i, i + 1, "Raw control character.");
      continue;
    }
  }

  // Token-level rules: mixed script, digit mixing, spacing.
  const indexByOffset = new Map(cps.map((c, idx) => [c.offset, idx]));
  const tokenRe = /\S+/gu;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(text)) !== null) {
    const token = m[0];
    const tokenOffset = m.index;
    const scripts = new Set<string>();
    let hasAsciiDigit = false;
    const indicDigitScripts = new Set<string>();
    for (const ch of token) {
      const cp = ch.codePointAt(0) as number;
      if (cp >= 0x30 && cp <= 0x39) { hasAsciiDigit = true; continue; }
      const digit = indicDigit(cp);
      if (digit) { indicDigitScripts.add(digit.script); continue; }
      if (/\p{L}/u.test(ch)) {
        const s = scriptOf(cp);
        if (s) scripts.add(s);
      }
    }
    const startIdx = indexByOffset.get(tokenOffset) ?? -1;
    const endIdx = startIdx + [...token].length;
    if (scripts.size > 1) {
      push("ITA018", startIdx, endIdx,
        `Word mixes scripts: ${[...scripts].sort().join(" + ")}. Possible lookalike character typed in the wrong script.`);
    }
    if ((hasAsciiDigit && indicDigitScripts.size > 0) || indicDigitScripts.size > 1) {
      push("ITA019", startIdx, endIdx,
        `Token mixes digit systems: ${[...(hasAsciiDigit ? ["ASCII"] : []), ...indicDigitScripts].join(" + ")}.`);
    }
  }

  // Spacing rules (offset-based, on the raw string)
  for (const match of text.matchAll(/ {2,}/g)) {
    const idx = indexByOffset.get(match.index) ?? -1;
    if (idx >= 0) push("ITA020", idx, idx + match[0].length, `${match[0].length} consecutive spaces.`);
  }
  for (const match of text.matchAll(/ +(?=[.,!?;:।॥])/gu)) {
    const idx = indexByOffset.get(match.index) ?? -1;
    if (idx >= 0) push("ITA021", idx, idx + match[0].length, "Space before punctuation.");
  }

  // Non-NFC (whole-text check; specific rules above already explain most
  // Indic cases, so only report when NFC still differs after removing the
  // spans those rules cover — approximated by checking chunk-wise).
  if (text.normalize("NFC") !== text) {
    const explained = new Set<number>();
    for (const f of findings) {
      if (["ITA005", "ITA006", "ITA007"].includes(f.ruleId)) {
        for (let o = f.offset; o < f.offset + f.length; o++) explained.add(o);
      }
    }
    // Find first position where NFC differs outside explained spans.
    const nfc = text.normalize("NFC");
    let i = 0;
    while (i < Math.min(text.length, nfc.length) && text[i] === nfc[i]) i++;
    if (!explained.has(i)) {
      const idx = cps.findIndex((c) => c.offset >= i);
      if (idx >= 0) {
        // Extend over the combining sequence for a useful example.
        let end = idx + 1;
        while (end < cps.length && /\p{M}/u.test(cps[end].ch)) end++;
        push("ITA001", idx, end, "Text is not in NFC; this sequence changes under NFC normalisation.");
      }
    }
  }

  findings.sort((a, b) => a.offset - b.offset || a.ruleId.localeCompare(b.ruleId));
  const countsByRule: Record<string, number> = {};
  const countsBySeverity: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const f of findings) {
    countsByRule[f.ruleId] = (countsByRule[f.ruleId] ?? 0) + 1;
    countsBySeverity[f.severity]++;
  }
  const maxSeverity: Severity | null =
    countsBySeverity.error > 0 ? "error" : countsBySeverity.warning > 0 ? "warning" : countsBySeverity.info > 0 ? "info" : null;
  return { findings, countsByRule, countsBySeverity, maxSeverity };
}
