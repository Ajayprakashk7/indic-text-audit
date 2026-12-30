import { test } from "node:test";
import assert from "node:assert/strict";
import { auditText, fixText, RULES } from "../dist/index.js";

const rules = (text) => auditText(text).findings.map((f) => f.ruleId);

// Malayalam fixtures via \u escapes so editors cannot mangle them.
const AVAN_ATOMIC = "\u0D05\u0D35\u0D7B"; // അവൻ
const AVAN_LEGACY = "\u0D05\u0D35\u0D28\u0D4D\u200D"; // അവന്‍ (legacy)

test("all six legacy chillu sequences are detected and fixed to atomic", () => {
  const pairs = [
    ["\u0D23\u0D4D\u200D", "\u0D7A"],
    ["\u0D28\u0D4D\u200D", "\u0D7B"],
    ["\u0D30\u0D4D\u200D", "\u0D7C"],
    ["\u0D32\u0D4D\u200D", "\u0D7D"],
    ["\u0D33\u0D4D\u200D", "\u0D7E"],
    ["\u0D15\u0D4D\u200D", "\u0D7F"],
  ];
  for (const [legacy, atomic] of pairs) {
    assert.ok(rules(legacy).includes("ITA002"), `expected ITA002 for ${legacy}`);
    assert.equal(fixText(legacy).text, atomic);
    assert.equal(auditText(atomic).findings.length, 0);
  }
  assert.equal(fixText(AVAN_LEGACY).text, AVAN_ATOMIC);
});

test("atomic chillu followed by stray joiner is flagged and cleaned", () => {
  for (const joiner of ["\u200D", "\u200C"]) {
    const text = AVAN_ATOMIC + joiner + " x";
    assert.ok(rules(text).includes("ITA003"));
    assert.equal(fixText(text).text, AVAN_ATOMIC + " x");
  }
});

test("legacy chillu-like for consonants without atomic form is report-only", () => {
  const text = "\u0D2C\u0D4D\u200D"; // ബ + virama + ZWJ
  const finding = auditText(text).findings.find((f) => f.ruleId === "ITA004");
  assert.ok(finding);
  assert.equal(finding.fixClass, "report-only");
  assert.equal(fixText(text).text, text);
});

test("word-final chillu without joiner is info and not rewritten", () => {
  const text = "\u0D05\u0D35\u0D28\u0D4D"; // അവന് (no ZWJ)
  const finding = auditText(text).findings.find((f) => f.ruleId === "ITA023");
  assert.ok(finding);
  assert.equal(finding.severity, "info");
  assert.equal(fixText(text).text, text);
});

test("two-part vowel signs: NFC-composable scripts (Malayalam/Tamil/Bengali/Odia)", () => {
  const cases = [
    ["\u0D15\u0D46\u0D3E", "\u0D15\u0D4A"], // Malayalam ko
    ["\u0D15\u0D47\u0D3E", "\u0D15\u0D4B"], // Malayalam koo
    ["\u0D15\u0D46\u0D57", "\u0D15\u0D4C"], // Malayalam kau
    ["\u0B95\u0BC6\u0BBE", "\u0B95\u0BCA"], // Tamil ko
    ["\u0B95\u0BC7\u0BBE", "\u0B95\u0BCB"], // Tamil koo
    ["\u0B95\u0BC6\u0BD7", "\u0B95\u0BCC"], // Tamil kau
    ["\u0995\u09C7\u09BE", "\u0995\u09CB"], // Bengali ko
    ["\u0995\u09C7\u09D7", "\u0995\u09CC"], // Bengali kou
    ["\u0B15\u0B47\u0B3E", "\u0B15\u0B4B"], // Odia ko
    ["\u0B15\u0B47\u0B57", "\u0B15\u0B4C"], // Odia kou
  ];
  for (const [decomposed, composed] of cases) {
    assert.ok(rules(decomposed).includes("ITA005"), decomposed);
    assert.equal(fixText(decomposed).text, composed);
    assert.equal(decomposed.normalize("NFC"), composed, "these pairs are NFC-composable");
  }
});

test("two-part vowel signs: scripts NFC cannot compose (Devanagari/Telugu/Kannada/Gujarati/Gurmukhi)", () => {
  const cases = [
    ["\u0915\u0947\u093E", "\u0915\u094B"], // Devanagari ko
    ["\u0915\u0947\u0948", "\u0915\u094C"], // Devanagari kau
    ["\u0C15\u0C46\u0C3E", "\u0C15\u0C4A"], // Telugu ko
    ["\u0C15\u0C47\u0C3E", "\u0C15\u0C4B"], // Telugu koo
    ["\u0C15\u0C46\u0C57", "\u0C15\u0C4C"], // Telugu kau
    ["\u0C95\u0CC6\u0CBE", "\u0C95\u0CCA"], // Kannada ko
    ["\u0C95\u0CC7\u0CBE", "\u0C95\u0CCB"], // Kannada koo
    ["\u0A95\u0AC7\u0ABE", "\u0A95\u0ACB"], // Gujarati ko
    ["\u0A95\u0AC7\u0AC8", "\u0A95\u0ACC"], // Gujarati kau
    ["\u0A15\u0A47\u0A3E", "\u0A15\u0A4B"], // Gurmukhi ko
    ["\u0A15\u0A47\u0A48", "\u0A15\u0A4C"], // Gurmukhi kau
  ];
  for (const [decomposed, composed] of cases) {
    assert.ok(rules(decomposed).includes("ITA005"), decomposed);
    assert.equal(fixText(decomposed).text, composed);
    assert.notEqual(decomposed.normalize("NFC"), composed, "NFC alone must not fix these");
  }
});

test("Devanagari nukta precomposed forms decompose to NFC form", () => {
  const cases = [
    ["\u0958", "\u0915\u093C"], ["\u0959", "\u0916\u093C"], ["\u095A", "\u0917\u093C"],
    ["\u095B", "\u091C\u093C"], ["\u095C", "\u0921\u093C"], ["\u095D", "\u0922\u093C"],
    ["\u095E", "\u092B\u093C"], ["\u095F", "\u092F\u093C"],
  ];
  for (const [pre, decomp] of cases) {
    assert.ok(rules(pre).includes("ITA006"));
    assert.equal(fixText(pre).text, decomp);
    assert.equal(pre.normalize("NFC"), decomp, "composition exclusion: NFC decomposes");
    assert.equal(auditText(decomp).findings.length, 0);
  }
});

test("Bengali য়/ড়/ঢ় precomposed forms are their own rule", () => {
  const cases = [
    ["\u09DC", "\u09A1\u09BC"], ["\u09DD", "\u09A2\u09BC"], ["\u09DF", "\u09AF\u09BC"],
  ];
  for (const [pre, decomp] of cases) {
    assert.ok(rules(pre).includes("ITA007"));
    assert.equal(fixText(pre).text, decomp);
  }
});

test("anusvara vs nasal-virama: Devanagari policy, never silent", () => {
  const nasal = "\u0938\u0919\u094D\u0917\u0940\u0924"; // सङ्गीत
  const anusvara = "\u0938\u0902\u0917\u0940\u0924"; // संगीत
  const finding = auditText(nasal).findings.find((f) => f.ruleId === "ITA008");
  assert.ok(finding);
  assert.equal(finding.fixClass, "policy-fix");
  assert.equal(fixText(nasal).text, nasal, "default fix must not convert");
  assert.equal(fixText(nasal, { anusvaraToAnusvara: true }).text, anusvara);
  assert.equal(auditText(anusvara).findings.length, 0);
  // Malayalam nasal conjunct is standard orthography: not flagged, never converted.
  const kandu = "\u0D15\u0D23\u0D4D\u0D1F\u0D41"; // കണ്ടു
  assert.ok(!rules(kandu).includes("ITA008"));
  assert.equal(fixText(kandu, { anusvaraToAnusvara: true }).text, kandu);
});

test("Bengali ya-phala/ra-phala joiner variants", () => {
  const yaPhala = "\u09B8\u09CD\u200C\u09AF"; // স + virama + ZWNJ + য
  const raPhala = "\u09AA\u09CD\u200D\u09B0"; // প + virama + ZWJ + র
  assert.ok(rules(yaPhala).includes("ITA009"));
  assert.ok(rules(raPhala).includes("ITA009"));
  assert.equal(fixText(yaPhala).text, yaPhala, "ZWNJ phala kept without policy flag");
  assert.equal(fixText(yaPhala, { stripStrayZwnj: true }).text, "\u09B8\u09CD\u09AF");
  assert.equal(fixText(raPhala).text, "\u09AA\u09CD\u09B0");
});

test("stray ZWJ removed; ZWJ after virama kept", () => {
  assert.ok(rules("a\u200Db").includes("ITA010"));
  assert.equal(fixText("a\u200Db").text, "ab");
  const halfForm = "\u0915\u094D\u200D\u0937"; // क्‍ष explicit half form
  assert.ok(!rules(halfForm).includes("ITA010"));
  assert.equal(fixText(halfForm).text, halfForm);
});

test("ZWNJ after virama is report-only; stray ZWNJ needs policy flag", () => {
  const explicit = "\u0915\u094D\u200C\u0937"; // क्‌ष
  const finding = auditText(explicit).findings.find((f) => f.ruleId === "ITA011");
  assert.ok(finding);
  assert.equal(finding.fixClass, "report-only");
  assert.equal(fixText(explicit, { stripStrayZwnj: true }).text, explicit);
  assert.ok(rules("a\u200Cb").includes("ITA012"));
  assert.equal(fixText("a\u200Cb").text, "a\u200Cb");
  assert.equal(fixText("a\u200Cb", { stripStrayZwnj: true }).text, "ab");
});

test("ZWSP, BOM, soft hyphen, bidi controls removed; bidi marks kept", () => {
  const dirty = "\uFEFFabc\u200Bdef\u00ADghi\u202Ejkl\u2066mno";
  const found = rules(dirty);
  for (const id of ["ITA013", "ITA014", "ITA015", "ITA016"]) assert.ok(found.includes(id), id);
  assert.equal(fixText(dirty).text, "abcdefghijklmno");
  assert.equal(fixText("a\u200Bb", { stripZwsp: false }).text, "a\u200Bb");
  const mark = "abc \u200E123";
  assert.ok(rules(mark).includes("ITA017"));
  assert.equal(fixText(mark).text, mark);
  // Mid-text BOM is an error, leading BOM a warning.
  assert.equal(auditText("a\uFEFFb").findings[0].severity, "error");
  assert.equal(auditText("\uFEFFab").findings[0].severity, "warning");
});

test("mixed-script word flagged, report-only", () => {
  const bad = "\u0D2E\u0D32a\u0D2F\u0D3E\u0D33\u0D02"; // മലaയാളം Latin a inside
  const finding = auditText(bad).findings.find((f) => f.ruleId === "ITA018");
  assert.ok(finding);
  assert.match(finding.message, /Latin \+ Malayalam/);
  assert.equal(fixText(bad).text, bad);
  assert.ok(!rules("\u0D2E\u0D32\u0D2F\u0D3E\u0D33\u0D02 hello").includes("ITA018"));
});

test("digit mixing is info", () => {
  const token = "\u0D68" + "026"; // ൨026 Malayalam digit + ASCII
  const finding = auditText(token).findings.find((f) => f.ruleId === "ITA019");
  assert.ok(finding);
  assert.equal(finding.severity, "info");
  assert.equal(auditText("\u0D68\u0D66\u0D68\u0D66").findings.length, 0);
});

test("double space and punctuation spacing are policy fixes", () => {
  const text = "hello  world .";
  assert.ok(rules(text).includes("ITA020"));
  assert.ok(rules(text).includes("ITA021"));
  assert.equal(fixText(text).text, text);
  assert.equal(fixText(text, { fixSpacing: true }).text, "hello world.");
});

test("non-NFC text flagged once per sequence and fixed", () => {
  const decomposed = "cafe\u0301"; // e + combining acute
  assert.ok(rules(decomposed).includes("ITA001"));
  assert.equal(fixText(decomposed).text, "caf\u00E9");
  // Nukta/vowel cases are attributed to their specific rules, not ITA001.
  assert.ok(!rules("\u095C").includes("ITA001"));
  assert.ok(!rules("\u0D15\u0D46\u0D3E").includes("ITA001"));
});

test("control characters flagged and removed, tab/newline kept", () => {
  const text = "a\u0007b\tc\nd";
  assert.ok(rules(text).includes("ITA022"));
  assert.equal(fixText(text).text, "ab\tc\nd");
});

test("clean Malayalam/Hindi/Bengali text has zero findings", () => {
  assert.equal(auditText(AVAN_ATOMIC + " \u0D2A\u0D41\u0D38\u0D4D\u0D24\u0D15\u0D02").findings.length, 0);
  assert.equal(auditText("\u0938\u0902\u0917\u0940\u0924 \u0915\u0925\u093E").findings.length, 0);
  assert.equal(auditText("\u09AE\u09C7\u09AF\u09BC\u09C7\u099F\u09BF").findings.length, 0);
});

test("rule catalogue is complete and self-consistent", () => {
  assert.ok(RULES.length >= 20);
  const ids = new Set(RULES.map((r) => r.id));
  assert.equal(ids.size, RULES.length);
  for (const rule of RULES) {
    assert.ok(["error", "warning", "info"].includes(rule.severity));
    assert.ok(["safe-fix", "policy-fix", "report-only"].includes(rule.fixClass));
    assert.ok(rule.explanation.length > 40);
  }
});

test("emoji ZWJ sequences and non-Indic contextual joiners are not stray findings", () => {
  for (const text of ["കേരളം 👩‍💻","👩🏽‍💻","👩‍❤️‍💋‍👩","می‌روم","م‍ر"]) {
    assert.ok(!rules(text).some(id=>["ITA010","ITA012"].includes(id)),text);
  }
});
