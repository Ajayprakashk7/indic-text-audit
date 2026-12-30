import { test } from "node:test";
import assert from "node:assert/strict";
import { clusterDuplicates, fixText, searchKey } from "../dist/index.js";

const AVAN_ATOMIC = "\u0D05\u0D35\u0D7B";
const AVAN_LEGACY = "\u0D05\u0D35\u0D28\u0D4D\u200D";
const AVAN_NO_JOINER = "\u0D05\u0D35\u0D28\u0D4D";

test("fix is idempotent on a nasty mixed string", () => {
  const nasty =
    "\uFEFF" + AVAN_LEGACY + " \u0D15\u0D46\u0D3E\u0D1F\u0D3F \u0958\u093F\u0932\u093E " +
    "\u09AE\u09C7\u09DF\u09C7\u099F\u09BF\u200B cafe\u0301\u202E \u0915\u0947\u093E\u0928\u093E";
  const once = fixText(nasty);
  const twice = fixText(once.text);
  assert.equal(twice.text, once.text);
  assert.equal(twice.changes.length, 0, "second fix should have nothing left to change");
});

test("offset map points at the real before/after spans", () => {
  const original = "xx " + AVAN_LEGACY + " yy \u0958 zz";
  const { text, changes } = fixText(original);
  assert.ok(changes.length >= 2);
  for (const change of changes) {
    assert.equal(
      original.slice(change.originalOffset, change.originalOffset + change.before.length),
      change.before,
      `originalOffset wrong for ${change.ruleId}`,
    );
    assert.equal(
      text.slice(change.newOffset, change.newOffset + change.after.length),
      change.after,
      `newOffset wrong for ${change.ruleId}`,
    );
    assert.match(change.beforeCodepoints, /^U\+[0-9A-F]{4}/);
  }
  const chillu = changes.find((c) => c.ruleId === "ITA002");
  assert.equal(chillu.beforeCodepoints, "U+0D28 U+0D4D U+200D");
  assert.equal(chillu.afterCodepoints, "U+0D7B");
});

test("search key collides for chillu variants", () => {
  assert.equal(searchKey(AVAN_LEGACY), searchKey(AVAN_ATOMIC));
  assert.equal(searchKey(AVAN_NO_JOINER), searchKey(AVAN_ATOMIC));
  assert.equal(searchKey(AVAN_ATOMIC + "\u200D"), searchKey(AVAN_ATOMIC));
});

test("search key collides for nukta, vowel and anusvara variants", () => {
  assert.equal(searchKey("\u0958\u093F\u0932\u093E"), searchKey("\u0915\u093C\u093F\u0932\u093E")); // क़िला
  assert.equal(searchKey("\u09AE\u09C7\u09DF\u09C7"), searchKey("\u09AE\u09C7\u09AF\u09BC\u09C7")); // মেয়ে
  assert.equal(searchKey("\u0915\u0947\u093E\u0928\u093E"), searchKey("\u0915\u094B\u0928\u093E")); // कोना
  assert.equal(searchKey("\u0938\u0919\u094D\u0917\u0940\u0924"), searchKey("\u0938\u0902\u0917\u0940\u0924")); // संगीत
});

test("search key folds digits, case, punctuation and whitespace", () => {
  assert.equal(searchKey("Year \u0D68\u0D66\u0D68\u0D6C!"), "year 2026");
  assert.equal(searchKey("  Hello,   WORLD. "), "hello world");
  assert.equal(searchKey("\u0915\u0925\u093E\u0964"), searchKey("\u0915\u0925\u093E")); // danda
  assert.equal(searchKey("Stra\u00DFe"), "strasse");
});

test("search key does not fold Malayalam nasal conjunct by default", () => {
  const conjunct = "\u0D05\u0D19\u0D4D\u0D15\u0D02"; // അങ്കം
  const anusvaraSpelling = "\u0D05\u0D02\u0D15\u0D02"; // അംകം (non-standard spelling)
  assert.notEqual(searchKey(conjunct), searchKey(anusvaraSpelling));
  assert.equal(
    searchKey(conjunct, { foldAnusvaraAllScripts: true }),
    searchKey(anusvaraSpelling, { foldAnusvaraAllScripts: true }),
  );
});

test("duplicate clustering separates encoding duplicates from exact ones", () => {
  const clusters = clusterDuplicates([
    { id: "a", text: AVAN_ATOMIC },
    { id: "b", text: AVAN_LEGACY },
    { id: "c", text: "unique text" },
    { id: "d", text: "same words" },
    { id: "e", text: "same words" },
    { id: "f", text: "!!!" },
  ]);
  assert.equal(clusters.length, 2);
  const encoding = clusters.find((c) => c.kind === "encoding");
  assert.deepEqual(encoding.members.map((m) => m.id), ["a", "b"]);
  assert.equal(encoding.distinctRawTexts, 2);
  assert.equal(encoding.diff.aCodepoints, "U+0D7B");
  assert.equal(encoding.diff.bCodepoints, "U+0D28 U+0D4D U+200D");
  const exact = clusters.find((c) => c.kind === "exact");
  assert.deepEqual(exact.members.map((m) => m.id), ["d", "e"]);
});

test("clustering is deterministic regardless of input order of distinct keys", () => {
  const records = [
    { id: "1", text: "\u0958\u093F\u0932\u093E" },
    { id: "2", text: "\u0915\u093C\u093F\u0932\u093E" },
    { id: "3", text: AVAN_ATOMIC },
    { id: "4", text: AVAN_LEGACY },
  ];
  const first = clusterDuplicates(records).map((c) => c.key);
  const second = clusterDuplicates([...records].reverse()).map((c) => c.key);
  assert.deepEqual(first, [...first].sort((x, y) => x.localeCompare(y)));
  assert.deepEqual(new Set(first), new Set(second));
});

test("meaningful emoji and non-Indic joiners survive safe repair and indexing", () => {
  for (const original of ["കേരളം 👩‍💻","👩🏽‍💻","👩‍❤️‍💋‍👩","می‌روم","م‍ر"]) {
    const fixed=fixText(original,{stripStrayZwnj:true});
    assert.equal(fixed.text,original);
    assert.equal(fixed.changes.length,0);
    assert.equal(searchKey(original),original);
    const stripped=original.replace(/[\u200C\u200D]/gu,"");
    assert.notEqual(searchKey(original),searchKey(stripped));
  }
});

test("dense removals preserve every UTF-16 offset without changing remaining text", () => {
  const count=4000, original="a\u200B".repeat(count);
  const r=fixText(original);
  assert.equal(r.text,"a".repeat(count));
  assert.equal(r.changes.length,count);
  for(let i=0;i<count;i++) {
    assert.equal(r.changes[i].originalOffset,i*2+1);
    assert.equal(r.changes[i].newOffset,i+1);
    assert.equal(r.changes[i].before,"\u200B");
    assert.equal(r.changes[i].after,"");
  }
});
