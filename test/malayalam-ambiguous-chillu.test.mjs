import { test } from "node:test";
import assert from "node:assert/strict";
import { auditText, fixText, searchKey, clusterDuplicates } from "../dist/index.js";

// Unicode 17, section 12.9: Special Cases Involving rra / Legacy Chillu
// Sequences. The same legacy sequence has two possible interpretations.
// https://unicode.org/versions/Unicode17.0.0/core-spec/chapter-12/
const ambiguous = "\u0D28\u0D4D\u200D\u0D31";
const sideBySide = "\u0D7B\u0D31";
const stacked = "\u0D7B\u0D4D\u0D31";
const ordinaryLegacy = "\u0D28\u0D4D\u200D";
const ordinaryAtomic = "\u0D7B";

test("ambiguous legacy na-virama-ZWJ-rra is report-only, not safely rewritten", () => {
  const input = "\u{1F4D6}" + ambiguous + "\u0D3F";
  const findings = auditText(input).findings;
  assert.equal(findings.length, 1);
  const finding = findings[0];
  assert.equal(finding.ruleId, "ITA024");
  assert.equal(finding.fixClass, "report-only");
  assert.equal(finding.severity, "error");
  assert.equal(finding.offset, 2);
  assert.equal(finding.length, 4);
  assert.equal(finding.match, ambiguous);
  assert.equal(finding.codepoints, "U+0D28 U+0D4D U+200D U+0D31");
  assert.deepEqual(fixText(input), {text: input, changes: []});
  assert.deepEqual(fixText(input, {stripStrayZwnj: true, anusvaraToAnusvara: true, fixSpacing: true}), {text: input, changes: []});
});

test("ambiguous search key stays distinct from both known interpretations and dedupe does not silently merge", () => {
  assert.equal(searchKey(ambiguous), ambiguous);
  assert.notEqual(searchKey(ambiguous), searchKey(sideBySide));
  assert.notEqual(searchKey(ambiguous), searchKey(stacked));
  assert.notEqual(searchKey(sideBySide), searchKey(stacked));
  const records = [ambiguous, sideBySide, stacked].map((text, i) => ({id: String(i), text}));
  assert.deepEqual(clusterDuplicates(records), []);
  const duplicate = clusterDuplicates([...records, {id: "repeat", text: ambiguous}]);
  assert.equal(duplicate.length, 1);
  assert.equal(duplicate[0].kind, "exact");
  assert.deepEqual(duplicate[0].members.map(m => m.id), ["0", "repeat"]);
});

test("ordinary legacy chillu still fixes beside the unresolved span and canonical forms are unchanged", () => {
  const input = ordinaryLegacy + " " + ambiguous + " " + ordinaryLegacy + "\u0D2E";
  const expected = ordinaryAtomic + " " + ambiguous + " " + ordinaryAtomic + "\u0D2E";
  const result = fixText(input);
  assert.equal(result.text, expected);
  assert.equal(fixText(result.text).text, expected);
  assert.equal(result.changes.length, 2);
  assert.equal(result.changes[0].originalOffset, 0);
  assert.equal(result.changes[1].originalOffset, ordinaryLegacy.length + 1 + ambiguous.length + 1);
  assert.equal(result.changes[1].newOffset, ordinaryAtomic.length + 1 + ambiguous.length + 1);
  assert.equal(auditText(expected).findings.filter(f => f.ruleId === "ITA024").length, 1);
  assert.deepEqual(fixText(sideBySide), {text:sideBySide, changes:[]});
  assert.deepEqual(fixText(stacked), {text:stacked, changes:[]});
  assert.equal(searchKey(ordinaryLegacy), searchKey(ordinaryAtomic));
});
