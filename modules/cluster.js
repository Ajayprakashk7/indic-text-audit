import { searchKey } from "./searchkey.js";
import { codepointDump } from "./rules/tables.js";
/** Codepoint-level diff between two strings (common prefix/suffix trimmed). */
export function codepointDiff(a, b) {
    const ac = [...a];
    const bc = [...b];
    let prefix = 0;
    while (prefix < Math.min(ac.length, bc.length) && ac[prefix] === bc[prefix])
        prefix++;
    let suffix = 0;
    while (suffix < Math.min(ac.length, bc.length) - prefix &&
        ac[ac.length - 1 - suffix] === bc[bc.length - 1 - suffix])
        suffix++;
    const aMiddle = ac.slice(prefix, ac.length - suffix).join("");
    const bMiddle = bc.slice(prefix, bc.length - suffix).join("");
    return {
        offsetA: ac.slice(0, prefix).join("").length,
        offsetB: bc.slice(0, prefix).join("").length,
        aMiddle,
        bMiddle,
        aCodepoints: codepointDump(aMiddle),
        bCodepoints: codepointDump(bMiddle),
    };
}
/**
 * Group records whose search keys collide.
 * - kind "encoding": same key, different raw text — the duplicates that
 *   exact-match dedupe misses (chillu variants, nukta spellings, ...).
 * - kind "exact": same key and identical raw text.
 * Records with an empty key (punctuation/whitespace only) are ignored.
 * Output order is deterministic: by key, then first member id.
 */
export function clusterDuplicates(records, options = {}) {
    const byKey = new Map();
    for (const record of records) {
        const key = searchKey(record.text, options);
        if (!key)
            continue;
        const group = byKey.get(key) ?? [];
        group.push(record);
        byKey.set(key, group);
    }
    const clusters = [];
    for (const [key, group] of byKey) {
        if (group.length < 2)
            continue;
        const distinct = [...new Set(group.map((r) => r.text))];
        const kind = distinct.length > 1 ? "encoding" : "exact";
        clusters.push({
            key,
            kind,
            members: group.map((r) => ({ id: r.id, text: r.text, source: r.source, field: r.field })),
            distinctRawTexts: distinct.length,
            diff: kind === "encoding" ? codepointDiff(distinct[0], distinct[1]) : undefined,
        });
    }
    clusters.sort((a, b) => a.key.localeCompare(b.key) || a.members[0].id.localeCompare(b.members[0].id));
    return clusters;
}
