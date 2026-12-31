import { expect, it } from "vitest";
import { matchCatalogItem } from "@claimguard/irdai-catalog";
import type { BasisPoints, LineItem, PolicyTerms } from "@claimguard/irdai-catalog";
import { parseHospitalBill, parseTpaSettlement } from "@claimguard/bill-parser";
import { auditBillVsTpaSettlement as audit, auditHospitalBill } from "../src/index.js";
import { bill, clause, entry, line, linked, p, ref, sheet, source, terms } from "./fixtures.js";

function compare(item: LineItem, cut = 2000, policy: PolicyTerms = terms) {
  return audit(bill(item), sheet(entry(item, cut)), policy);
}

it.each(["pharmacy", "implant", "device", "ambulance", "icu", "consumable", "diagnostics", "package"] as const)(
  "flags excluded %s cuts even without any caps and keeps co-pay separate", category => {
    const item = line("a", category);
    if (category === "consumable") item.pricing = "mrp";
    if (category === "diagnostics") item.pricing = "standard";
    if (category === "package") { item.isPackage = true; item.pricing = "fixed"; }
    const report = audit(bill(item), sheet(entry(item, 2000)));
    expect(report.findings.find(f => f.rule === "CG-PROP-001")).toMatchObject({
      code: "WRONGFUL_PROPORTIONATE_DEDUCTION", recipient: "INSURER_GRO", severity: "error", status: "review",
    });
    expect(report.findings.some(f => ["CG-PROP-002", "CG-PROP-003"].includes(f.rule))).toBe(false);
    expect(audit(bill(item), sheet(entry(item, 2000, "co-pay"))).findings.some(f => f.rule === "CG-PROP-001")).toBe(false);
  });

it.each(["doctor", "surgeon", "anesthetist", "nursing", "ot", "procedure"] as const)(
  "requires provenance for %s and abstains on conflicting tariffs", category => {
    const item = line("a", category);
    expect(compare({ ...item, tariffLinkedToRoom: true }).findings.some(f => f.evidenceStatus === "NEEDS_TARIFF_PROOF")).toBe(true);
    expect(compare(linked(item, false)).findings.some(f => f.rule === "CG-PROP-001")).toBe(true);
    const conflicting = audit(bill(linked(item)), sheet(entry(item, 100)), terms, { conflictingTariffIds: [item.id] });
    expect(conflicting.findings.some(f => f.rule === "CG-PROP-002")).toBe(true);
    expect(conflicting.waterfall.potentialRecoveryPaise).toBeUndefined();
  });

it("uses the exact payable fraction, cites verified clauses and recovers only the excess", () => {
  const item = linked(line("a", "doctor", 1000100));
  const result = audit(bill(item), sheet(entry(item, 210020, "proportionate", "Policy Clause 4.2")), terms);
  expect(result.findings).toMatchObject([{ rule: "CG-PROP-003", expectedPaise: 200020, status: "confirmed", citations: [clause] }]);
  expect(result.reconciliation.status).toBe("complete");
  expect(result.waterfall).toMatchObject({
    totalBilledPaise: 1000100, expectedNetPayablePaise: 800080, actualTpaApprovedPaise: 790080,
    policyValidDeductionsPaise: 200020, insurerDisputablePaise: 10000, potentialRecoveryPaise: 10000,
  });
  expect(audit(bill(item), sheet(entry(item, 200020, "proportionate", "4.2")), terms).findings).toEqual([]);
  const half = compare(linked(line("b", "doctor", 1)), 1, { ...terms, roomRentCapPerDayPaise: p(250000) });
  expect(half.waterfall.expectedNetPayablePaise).toBe(1);
});

it("checks direct room and ICU caps separately and never compounds a room ratio", () => {
  const result = auditHospitalBill(bill(line("a", "room", 500000), line("b", "icu", 500000)), terms);
  expect(result.lines.map(r => r.deducted)).toEqual([100000, 50000]);
  expect(result.waterfall.expectedNetPayablePaise).toBe(850000);
  const item = linked(line("c"));
  const within = compare(item, 50, { ...terms, roomRentCapPerDayPaise: p(500000) });
  expect(within.findings.find(f => f.rule === "CG-PROP-003")?.expectedPaise).toBe(0);
  const uncapped = compare(item, 50, { ...terms, stay: terms.stay.map(s => ({ ...s, limit: { kind: "uncapped" } })) });
  expect(uncapped.findings.find(f => f.rule === "CG-PROP-003")?.expectedPaise).toBe(0);
  const missing = compare(item, 50, { ...terms, stay: [] });
  expect(missing.findings.some(f => f.rule === "CG-PROP-003")).toBe(false);
  expect(missing.waterfall.expectedNetPayablePaise).toBeUndefined();
});

it("checks rider conflicts and double deductions without treating List I as a hospital dispute", () => {
  const item = line("a", "consumable", 100, "Gloves (Exam / Nitrile)");
  const citation = matchCatalogItem(item.description)!.listCitation;
  const policy = { ...terms, optionalCover: [{ item: { ...citation, list: "I" as const }, status: "covered" as const, source: clause }] };
  const result = audit(bill(item), sheet(entry(item, 75, "exclusion", "IRDAI List I, Item 56")), policy);
  expect(result.findings.every(f => f.recipient === "INSURER_GRO")).toBe(true);
  expect(result.findings.some(f => f.rule === "CG-IRDAI-L1" && f.status === "confirmed")).toBe(true);
  expect(result.waterfall.insurerDisputablePaise).toBe(75);
  const a = entry(item, 75, "exclusion");
  const twice = audit(bill(item), sheet({ ...a, deductions: [...a.deductions, { ...a.deductions[0]!, id: "d2" }] }), policy);
  expect(twice.findings.some(f => f.rule === "CG-MATH-001")).toBe(true);
  expect(twice.waterfall.potentialRecoveryPaise).toBeUndefined();
});

it("checks unsupported citations and preserves verified 17(b) authority separately", () => {
  const item = linked(line("a"));
  for (const citation of ["", "5.6", "IRDAI List I Item 999"]) {
    const result = audit(bill(item), sheet(entry(item, 2000, "proportionate", citation)), terms,
      { reviewedSettlement: true, verified2024SettlementRule: ref });
    expect(result.findings).toMatchObject([{ rule: "CG-TPA-UNCITED-001", recipient: "INSURER_GRO",
      status: citation ? "review" : "confirmed", citations: [{ clause: "Chapter I paragraph 17(b)" }] }]);
  }
  expect(compare(item, 0).findings).toEqual([]);
});

it("does not assert 17(b) across missing, pre-effective or contradictory dates", () => {
  const item = linked(line("a"));
  const options = { edition: { kind: "manual", version: "IRDAI-2024-05-29" }, verified2024SettlementRule: ref } as const;
  const early = "2024-05-28" as typeof terms.stay[number]["from"];
  const { admission, ...undated } = bill(item);
  const settlement = sheet(entry(item, 2000));
  for (const report of [
    audit(undated, settlement, terms, options),
    audit({ ...undated, admission: early }, settlement, terms, options),
    audit(bill(item), { ...settlement, issued: early }, terms, options),
    audit(bill(item), settlement, { ...terms, through: early }, options),
  ]) {
    expect(report.findings.find(f => f.rule === "CG-TPA-UNCITED-001")?.citations).toEqual([]);
  }
});

it("applies ordered policy steps to the remaining base and allocates equal remainders by ID", () => {
  const policy: PolicyTerms = { ...terms, conditions: { status: "confirmed", orderedSteps: [
    { id: "d", kind: "deductible", remaining: p(1), scope: "claim", source: clause },
    { id: "s", kind: "sub-limit", remaining: p(90), scope: "claim", source: clause },
    { id: "c", kind: "co-pay", rate: 500 as BasisPoints, scope: "claim", source: clause },
  ] } };
  const a = line("a", "pharmacy", 50), b = line("b", "device", 50);
  const result = auditHospitalBill(bill(b, a), policy);
  expect(result.lines[1]?.adjustments.deductible).toBe(1);
  expect(result.waterfall.steps.map(step => step.deducted)).toEqual([1, 9, 5]);
  expect(result.waterfall.expectedNetPayablePaise).toBe(85);
  for (const kind of ["co-pay", "sub-limit", "deductible"] as const) {
    const issue = audit(bill(a), sheet(entry(a, 40, kind, "4.2")), policy);
    expect(issue.findings[0]).toMatchObject({ rule: "CG-MATH-001", recipient: "INSURER_GRO" });
  }
});

it("matches parsed heads, retains ambiguous groups and accepts a confirmed group", () => {
  const b = parseHospitalBill("Description|Amount\nParacetamol|50").document;
  const s = parseTpaSettlement("Head|Billed|Approved|Deducted\nMedicines|50|50|0").document;
  expect(audit(b, s, terms).matches[0]?.status).toBe("matched");
  const two = bill(...[line("a", "pharmacy", 5000), line("b", "pharmacy", 5000)]);
  expect(audit(two, s, terms).matches[0]?.status).toBe("ambiguous");
  const group = parseTpaSettlement("Head|Billed|Approved|Deducted\nMedicines|100|100|0").document;
  const result = audit(two, group, terms, { confirmedGroups: [{ entryId: group.entries[0]!.id, lineIds: ["a", "b"] }] });
  expect(result.matches[0]?.allocation?.map(a => a.paise)).toEqual([5000, 5000]);
  expect(result.reconciliation.status).toBe("complete");
});

it("compares a claim deductible once even when the TPA charges it entirely to one entry", () => {
  const policy: PolicyTerms = { ...terms, conditions: { status: "confirmed", orderedSteps: [
    { id: "ded", kind: "deductible", remaining: p(100), scope: "claim", source: clause },
  ] } };
  const a = line("a", "pharmacy", 200), b = line("b", "device", 200);
  const run = (cut: number) => audit(bill(a, b),
    sheet(entry(a, cut, "deductible", "4.2"), entry(b, 0, "deductible")), policy);
  expect(run(100).findings).toEqual([]);
  expect(run(100).waterfall.potentialRecoveryPaise).toBe(0);
  expect(run(110).findings).toMatchObject([{ rule: "CG-MATH-001", expectedPaise: 100 }]);
  expect(run(110).waterfall.potentialRecoveryPaise).toBe(10);
});

it("rounds large products without unsafe numeric multiplication", () => {
  const item = linked(line("a", "doctor", Number.MAX_SAFE_INTEGER));
  const expected = Number((BigInt(Number.MAX_SAFE_INTEGER) * 4n + 2n) / 5n);
  const result = compare(item, Number.MAX_SAFE_INTEGER - expected);
  expect(result.waterfall.expectedNetPayablePaise).toBe(expected);
  expect(result.waterfall.potentialRecoveryPaise).toBe(0);
});

it("keeps aggregate-only and contradictory settlement evidence outside unsupported recoveries", () => {
  const a = line("a", "device", 100);
  const stated = { billed: source(100), approved: source(75), deducted: source(25) };
  const aggregate = audit(bill(a), { ...sheet(), stated }, terms);
  expect(aggregate.reconciliation).toMatchObject({ status: "partial", observed: { approved: 75 } });
  expect(aggregate.waterfall.potentialRecoveryPaise).toBeUndefined();
  const conflict = audit(bill(a), { ...sheet(entry(a, 0)), stated }, terms);
  expect(conflict.findings.some(f => f.rule === "CG-MATH-001")).toBe(true);
  expect(conflict.waterfall.potentialRecoveryPaise).toBeUndefined();
  for (const invalid of [-1, 101, 1.2, NaN, Infinity]) {
    const result = audit(bill(a), sheet({ ...entry(a, 0), approved: source(invalid) }), terms);
    expect(result.findings[0]?.rule).toBe("CG-MATH-001");
    expect(result.observedEntries).toHaveLength(0);
  }
});

it("only applies the broader historical exclusion with evidence of applicability", () => {
  const item = linked(line("a", "diagnostics"));
  const s = sheet(entry(item, 100));
  const edition = { kind: "legacy-override", version: "IRDAI-2020-07-22", source: ref } as const;
  const policy = { ...terms, proportionate: { enabled: true, associated: "claim" as const, source: clause } };
  const historical = audit(bill(item), s, policy, { edition, verified2020Norms: ref });
  expect(historical.findings.find(f => f.rule === "CG-PROP-001")).toMatchObject({
    status: "confirmed", citations: [clause, { circular: "IRDAI/HLT/REG/CIR/151/06/2020", clause: "4" }],
  });
  for (const options of [{ edition }, { verified2020Norms: ref }]) {
    expect(audit(bill(item), s, policy, options).findings.some(f => f.rule === "CG-PROP-001")).toBe(false);
  }
});

it("resolves a reported proportionate clause and avoids ratios for missing caps or ambiguous transfers", () => {
  const a = linked(line("a"));
  const s = sheet(entry(a, 2001, "unknown", "Clause 4.2"));
  expect(audit(bill(a), s, terms).findings[0]?.rule).toBe("CG-PROP-003");
  const { roomRentCapPerDayPaise: cap, ...withoutCap } = terms;
  expect(cap).toBe(400000);
  for (const policy of [withoutCap, { ...terms, stay: [...terms.stay, { ...terms.stay[0]!, id: "overlap" }] }]) {
    const result = audit(bill(a), s, policy);
    expect(result.findings.some(f => f.rule === "CG-PROP-003")).toBe(false);
    expect(result.waterfall.potentialRecoveryPaise).toBeUndefined();
  }
});

it("does not attribute a group cut to either member without a supported split", () => {
  const a = linked(line("a")), b = line("b", "device");
  const s = sheet({ ...entry(a, 1500), billed: source(20000), approved: source(18500), billLineRefs: ["a", "b"] });
  const result = audit(bill(a, b), s, terms);
  expect(result.findings.some(f => f.rule.startsWith("CG-PROP"))).toBe(false);
  expect(result.reconciliation.status).toBe("partial");
  expect(result.waterfall.potentialRecoveryPaise).toBeUndefined();
});

it("keeps two repeated List I deductions visible even when their sum happens to balance", () => {
  const item = line("a", "consumable", 100, "Gloves (Exam / Nitrile)");
  const citation = matchCatalogItem(item.description)!.listCitation;
  const policy = { ...terms, optionalCover: [{ item: { ...citation, list: "I" as const }, status: "excluded" as const, source: clause }] };
  const row = entry(item, 50, "exclusion", "IRDAI List I, Item 56");
  const result = audit(bill(item), sheet({ ...row, approved: source(0),
    deductions: [...row.deductions, { ...row.deductions[0]!, id: "repeat" }] }), policy);
  expect(result.findings.filter(f => f.exportable)).toMatchObject([{ rule: "CG-IRDAI-L1", status: "review" }]);
  expect(result.waterfall.policyValidDeductionsPaise).toBe(100);
  expect(result.waterfall.potentialRecoveryPaise).toBe(0);
});
