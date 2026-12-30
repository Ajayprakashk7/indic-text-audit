import type { Change, FixResult, PolicyOptions } from "./types.js";
import {
  ATOMIC_CHILLU,
  BENGALI_VIRAMA,
  BIDI_CONTROLS,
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
  cpString,
  protectedJoiner,
  isAmbiguousMalayalamRra,
} from "./rules/tables.js";

/**
 * Fix engine. Text is held as items (one codepoint each) carrying their
 * original UTF-16 span, so every change can report exact original and new
 * offsets even after several passes. Passes run specific-to-general:
 * Indic encoding rules first (precise attribution), NFC last.
 * Policy/report-only findings (anusvara choice, ZWNJ after virama,
 * mixed script, digit mixing) are never changed unless the matching
 * policy option is set. fixText is idempotent: fix(fix(x)).text === fix(x).text.
 */
interface Item {
  ch: string;
  cp: number;
  origStart: number;
  origEnd: number;
}

interface PendingChange {
  ruleId: string;
  originalOffset: number;
  before: string;
  after: string;
  /** Identity of the first emitted item, to locate newOffset at the end. */
  emitted: Item | null;
  /** Original offset just past `before`, for fallback placement. */
  origEnd: number;
}

const VOWEL_BY_PAIR = new Map(TWO_PART_VOWELS.map((v) => [`${v.decomposed[0]},${v.decomposed[1]}`, v]));

export function fixText(text: string, policy: PolicyOptions = {}): FixResult {
  let items: Item[] = [];
  {
    let offset = 0;
    for (const ch of text) {
      items.push({ ch, cp: ch.codePointAt(0) as number, origStart: offset, origEnd: offset + ch.length });
      offset += ch.length;
    }
  }
  const pending: PendingChange[] = [];

  const record = (ruleId: string, matched: Item[], after: string, emitted: Item | null) => {
    pending.push({
      ruleId,
      originalOffset: matched[0].origStart,
      before: matched.map((i) => i.ch).join(""),
      after,
      emitted,
      origEnd: matched[matched.length - 1].origEnd,
    });
  };
  const makeItems = (s: string, matched: Item[]): Item[] => {
    const out: Item[] = [];
    for (const ch of s) {
      out.push({ ch, cp: ch.codePointAt(0) as number, origStart: matched[0].origStart, origEnd: matched[matched.length - 1].origEnd });
    }
    return out;
  };

  /** One left-to-right pass. `tryMatch` returns [consumed, replacement, ruleId] or null. */
  const pass = (tryMatch: (items: Item[], i: number) => [number, string, string] | null) => {
    const out: Item[] = [];
    let i = 0;
    while (i < items.length) {
      const hit = tryMatch(items, i);
      if (!hit) {
        out.push(items[i]);
        i++;
        continue;
      }
      const [consumed, replacement, ruleId] = hit;
      const matched = items.slice(i, i + consumed);
      const emitted = makeItems(replacement, matched);
      record(ruleId, matched, replacement, emitted[0] ?? null);
      out.push(...emitted);
      i += consumed;
    }
    items = out;
  };

  const at = (arr: Item[], i: number): number => (i >= 0 && i < arr.length ? arr[i].cp : -1);

  // Pass 1: Malayalam chillu (legacy -> atomic; atomic + stray joiner -> atomic)
  pass((arr, i) => {
    const chillu = CHILLU_BY_CONSONANT.get(arr[i].cp);
    // No provenance: keep the exact ambiguous four-codepoint sequence.
    if (isAmbiguousMalayalamRra(arr[i].cp, at(arr, i + 1), at(arr, i + 2), at(arr, i + 3))) return null;
    if (chillu && at(arr, i + 1) === MALAYALAM_VIRAMA && at(arr, i + 2) === ZWJ) {
      return [3, cpString(chillu.atomic), "ITA002"];
    }
    if (ATOMIC_CHILLU.has(arr[i].cp) && (at(arr, i + 1) === ZWJ || at(arr, i + 1) === ZWNJ)) {
      return [2, arr[i].ch, "ITA003"];
    }
    return null;
  });

  // Pass 2: two-part vowel composition (incl. pairs NFC cannot compose)
  pass((arr, i) => {
    const v = VOWEL_BY_PAIR.get(`${arr[i].cp},${at(arr, i + 1)}`);
    return v ? [2, cpString(v.composed), "ITA005"] : null;
  });

  // Pass 3: nukta decomposition to the NFC canonical form
  pass((arr, i) => {
    const n = NUKTA_BY_PRECOMPOSED.get(arr[i].cp);
    if (!n) return null;
    return [1, cpString(n.base, n.nukta), n.script === "Bengali" ? "ITA007" : "ITA006"];
  });

  // Pass 4 (policy): Devanagari nasal+virama -> anusvara
  if (policy.anusvaraToAnusvara) {
    const deva = NASAL_VARIANTS.find((v) => v.convertible);
    if (deva) {
      pass((arr, i) => {
        if (at(arr, i + 1) !== deva.virama) return null;
        const group = deva.groups.find((g) => g.nasal === arr[i].cp);
        if (group && group.stops.includes(at(arr, i + 2))) {
          return [2, cpString(deva.anusvara), "ITA008"];
        }
        return null;
      });
    }
  }

  // Pass 5: invisible junk and stray joiners.
  // ZWJ/ZWNJ after a virama are shaping choices and are always kept here,
  // except the Bengali phala ZWJ which ITA009 covers as stray shaping junk
  // only when it is ZWJ; ZWNJ in phala position needs the policy flag.
  pass((arr, i) => {
    const cp = arr[i].cp;
    const prev = at(arr, i - 1);
    if (cp === BOM) return [1, "", "ITA014"];
    if (cp === SOFT_HYPHEN) return [1, "", "ITA015"];
    if (BIDI_CONTROLS.has(cp)) return [1, "", "ITA016"];
    if ((cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) || cp === 0x7f) return [1, "", "ITA022"];
    if (cp === ZWSP && policy.stripZwsp !== false) return [1, "", "ITA013"];
    if (cp === ZWJ) {
      const phala = prev === BENGALI_VIRAMA && (at(arr, i + 1) === 0x09af || at(arr, i + 1) === 0x09b0);
      if (phala) return [1, "", "ITA009"];
      if (!VIRAMAS.has(prev) && !protectedJoiner(arr[i-1]?.ch ?? "", arr[i+1]?.ch ?? "")) return [1, "", "ITA010"];
      return null; // after virama: legitimate half-form request
    }
    if (cp === ZWNJ && policy.stripStrayZwnj) {
      const phala = prev === BENGALI_VIRAMA && (at(arr, i + 1) === 0x09af || at(arr, i + 1) === 0x09b0);
      if (phala) return [1, "", "ITA009"];
      if (!VIRAMAS.has(prev) && !protectedJoiner(arr[i-1]?.ch ?? "", arr[i+1]?.ch ?? "")) return [1, "", "ITA012"];
      return null; // ZWNJ after virama is never removed
    }
    return null;
  });

  // Pass 6 (policy): spacing
  if (policy.fixSpacing) {
    pass((arr, i) => {
      if (arr[i].cp !== 0x20) return null;
      let j = i;
      while (j < arr.length && arr[j].cp === 0x20) j++;
      const run = j - i;
      const nextCh = j < arr.length ? arr[j].ch : "";
      if (run >= 2 && /[.,!?;:।॥]/u.test(nextCh)) return [run, "", "ITA021"];
      if (run >= 2) return [run, " ", "ITA020"];
      if (run === 1 && /[.,!?;:।॥]/u.test(nextCh)) return [1, "", "ITA021"];
      return null;
    });
  }

  // Pass 7: NFC, chunk-wise (base + combining marks) so offsets stay exact.
  {
    const out: Item[] = [];
    let i = 0;
    while (i < items.length) {
      let j = i + 1;
      // Hangul jamo compose across starters; keep a jamo run in one chunk.
      const isJamo = (cp: number) => cp >= 0x1100 && cp <= 0x11ff;
      if (isJamo(items[i].cp)) {
        while (j < items.length && isJamo(items[j].cp)) j++;
      } else {
        while (j < items.length && /\p{M}/u.test(items[j].ch)) j++;
      }
      const chunk = items.slice(i, j);
      const chunkText = chunk.map((c) => c.ch).join("");
      const nfc = chunkText.normalize("NFC");
      if (nfc !== chunkText) {
        const emitted = makeItems(nfc, chunk);
        record("ITA001", chunk, nfc, emitted[0] ?? null);
        out.push(...emitted);
      } else {
        out.push(...chunk);
      }
      i = j;
    }
    items = out;
  }

  const fixed = items.map((i) => i.ch).join("");
  // Locate each change in the final text via emitted-item identity.
  const itemOffsets = new Map<Item, number>();
  {
    let offset = 0;
    for (const item of items) {
      itemOffsets.set(item, offset);
      offset += item.ch.length;
    }
  }
  const changes: Change[] = pending.map((p) => {
    let newOffset: number;
    if (p.emitted && itemOffsets.has(p.emitted)) {
      newOffset = itemOffsets.get(p.emitted) as number;
    } else {
      // Removal (or a later pass rewrote the emitted item): the change sits
      // where the next surviving item from at/after origEnd begins.
      // Passes preserve nondecreasing original starts. A binary lower bound
      // avoids a whole-output scan for every removal in large corpora.
      let lo = 0, hi = items.length;
      while (lo < hi) {
        const mid = lo + ((hi - lo) >>> 1);
        if (items[mid].origStart < p.origEnd) lo = mid + 1;
        else hi = mid;
      }
      newOffset = lo < items.length ? (itemOffsets.get(items[lo]) as number) : fixed.length;
    }
    return {
      ruleId: p.ruleId,
      originalOffset: p.originalOffset,
      newOffset,
      before: p.before,
      after: p.after,
      beforeCodepoints: codepointDump(p.before),
      afterCodepoints: codepointDump(p.after),
    };
  });
  changes.sort((a, b) => a.originalOffset - b.originalOffset);
  return { text: fixed, changes };
}
