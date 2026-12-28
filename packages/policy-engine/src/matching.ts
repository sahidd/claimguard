import { normalizeItemDescription as normalize } from "@claimguard/irdai-catalog";
import type { Category, LineItem } from "@claimguard/irdai-catalog";
import type { Audit, Entry } from "./audit.js";
import { sum, valid } from "./money.js";

const heads: Record<string, Category> = {
  "room rent": "room", medicines: "pharmacy", lab: "diagnostics", "doctor fees": "doctor",
  "surgeon fees": "surgeon", consumables: "consumable", "ot charges": "ot",
};

export function matchEntries(ctx: Audit, entries: readonly Entry[]) {
  const result = new Map<string, LineItem[]>();
  const claimed = new Set<string>();
  const lines = [...ctx.lines.values()].filter(row => row.billed > 0).map(row => ctx.items.get(row.id)!);
  const refs = (entry: Entry) => ctx.options.confirmedGroups?.find(g => g.entryId === entry.id)?.lineIds ?? entry.billLineRefs;
  // Reserve explicit mappings first. Competing references never consume the same line twice.
  const counts = new Map<string, number>();
  for (const entry of entries) for (const id of refs(entry) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
  const candidates = entries.map(entry => {
    const ids = refs(entry);
    const billed = entry.billed?.paise;
    if (ids?.length) {
      const selected = ids.flatMap(id => ctx.lines.has(id) ? [ctx.items.get(id)!] : []);
      return { entry, selected, ambiguous: selected.length !== ids.length || ids.some(id => counts.get(id) !== 1) };
    }
    const name = normalize(entry.description ?? "");
    const available = lines.filter(line => !counts.has(line.id) &&
      (!entry.serviceDate || entry.serviceDate === line.serviceDate) && valid(billed) &&
      ctx.lines.get(line.id)?.billed === billed);
    let selected = name ? available.filter(line => normalize(line.description) === name ||
      (line.providerCode && normalize(line.providerCode) === name)) : [];
    if (!selected.length) selected = available.filter(line => line.category === name ||
      line.category === (Object.hasOwn(heads, name) ? heads[name] : undefined));
    return { entry, selected, ambiguous: selected.length > 1 };
  });
  const used = new Map<string, number>();
  for (const candidate of candidates) if (!candidate.ambiguous) {
    for (const line of candidate.selected) used.set(line.id, (used.get(line.id) ?? 0) + 1);
  }
  for (const { entry, selected, ambiguous } of candidates) {
    const amounts = selected.map(line => ctx.lines.get(line.id)!.billed);
    const consistent = !entry.billed || entry.billed.paise === sum(amounts);
    const status = !selected.length ? "unmatched" : ambiguous || !consistent ||
      selected.some(line => used.get(line.id) !== 1) ? "ambiguous" : "matched";
    const match = { status, billLineIds: selected.map(line => line.id), settlementEntryIds: [entry.id] } as const;
    if (status === "matched") {
      result.set(entry.id, selected);
      selected.forEach(line => claimed.add(line.id));
      ctx.matches.push({ ...match, allocation: selected.map((line, i) => ({
        lineId: line.id, entryId: entry.id, paise: amounts[i]!,
      })) });
    } else {
      ctx.matches.push(match);
      ctx.reasons.add("Unresolved settlement mappings.");
      ctx.add({ rule: "match-review", lines: selected, entries: [entry], severity: "info",
        message: "Confirm the settlement mapping and billed base." });
    }
  }
  for (const line of lines) if (!claimed.has(line.id)) {
    ctx.matches.push({ status: "unmatched", billLineIds: [line.id], settlementEntryIds: [] });
    ctx.reasons.add("Unmatched hospital charges.");
  }
  return result;
}
