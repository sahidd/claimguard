import { expect, it } from "vitest";
import type { DecimalQuantity, IsoDate } from "@claimguard/irdai-catalog";
import { parseHospitalBill } from "@claimguard/bill-parser";
import { assertAuditInvariants, auditHospitalBill as audit } from "../src/index.js";
import { bill, day, line, p, ref, source, terms } from "./fixtures.js";

it("classifies List I on the dashboard only, with the original source across both editions", () => {
  const b = bill(line("1", "consumable", 75, "Gloves (Exam / Nitrile)"));
  for (const [admission, version] of [["2024-05-28", "IRDAI-2020-07-22"], ["2024-05-29", "IRDAI-2024-05-29"]] as const) {
    const result = audit({ ...b, admission: admission as IsoDate });
    expect(result.edition).toEqual({ kind: "admission-default", version });
    expect(result.catalogVersion).toBe(version);
    expect(result.findings).toMatchObject([{ rule: "CG-IRDAI-L1", exportable: false, severity: "info",
      citations: [{ kind: "irdai-list", list: "I", itemNumber: 56, circularVersion: "IRDAI-2020-07-22",
        applicability: admission === "2024-05-29" ? "historical" : "unknown" }] }]);
  }
  const edition = { kind: "legacy-override", version: "IRDAI-2020-07-22", source: ref } as const;
  expect(audit(b, terms, { edition }).edition).toEqual(edition);
  expect(audit(b, terms, { edition }).catalogVersion).toBe(edition.version);
  expect(audit({ ...b, admission: "2025-02-30" as IsoDate }).edition.kind).toBe("unresolved");
  expect(audit(bill(line("1", "consumable", 5, "Cotton roll / gauze swab"))).findings).toEqual([]);
});

it.each([
  ["Handwash", "room", "CG-IRDAI-L2", "II", 2],
  ["Gauze", "procedure", "CG-IRDAI-L3", "III", 8],
  ["Urine container", "diagnostics", "CG-IRDAI-L4", "IV", 3],
] as const)("requires a separate positive charge and context for %s", (label, category, rule, list, itemNumber) => {
  const a = line("a", "consumable", 100, label);
  const b = line("b", category);
  expect(audit(bill(a, b)).findings).toMatchObject([{ rule, severity: "warning", recipient: "HOSPITAL",
    citations: [{ list, itemNumber, annexure: "I" }] }]);
  for (const input of [bill(a), bill({ ...a, separateCharge: "no" }, b), bill({ ...a, kind: "included" }, b),
    bill({ ...a, statedAmount: source(0) }, b), bill(a, { ...b, encounterRef: "B" })]) {
    expect(audit(input).findings.some(f => f.rule === rule)).toBe(false);
  }
});

it("keeps all plausible citations for review without classifying a merged separate charge", () => {
  const merged = line("m", "other", 500, "Admission / file opening fee");
  const report = audit(bill(merged, line("r", "room"), line("t", "treatment")));
  expect(report.findings).toMatchObject([{
    rule: "match-review", status: "review", exportable: false, billLineIds: ["m"],
    citations: [{ list: "II", itemNumber: 34, applicability: "historical" },
      { list: "IV", itemNumber: 1, applicability: "historical" }],
  }]);
  expect(report.waterfall.hospitalDisputablePaise).toBe(0);
});

it("reviews near duplicate fees and requires evidence to remove an amount", () => {
  const a = line("a", "doctor", 100, "Visit");
  const b = line("b", "doctor", 100, "Visit Fee");
  const review = { originalId: "a", repeatId: "b", sameService: true, source: ref };
  expect(audit(bill(a, b)).findings[0]).toMatchObject({ rule: "CG-DUP-001", status: "review" });
  const confirmed = audit(bill(a, b), terms, { duplicateReviews: [review] });
  expect(confirmed.findings[0]).toMatchObject({ status: "confirmed", severity: "error" });
  expect(confirmed.waterfall.hospitalDisputablePaise).toBe(100);
  expect(audit(bill(a, b), terms, { duplicateReviews: [{ ...review, sameService: false }] }).findings).toEqual([]);
  expect(audit(bill(a, { ...b, source: a.source })).findings[0]?.rule).toBe("match-review");
  expect(audit(bill(a, { ...b, unit: "shift" })).findings).toEqual([]);
});

it("uses the reviewed repeat ID in either row order, including distinct administrations", () => {
  const original = line("a", "doctor", 80000, "Visit");
  const repeat = line("b", "doctor", 80000, "Visit");
  for (const rows of [[original, repeat], [repeat, original]]) {
    const review = { originalId: "a", repeatId: "b", sameService: true, source: ref };
    const result = audit(bill(...rows), terms, { duplicateReviews: [review] });
    expect(result.findings).toMatchObject([{ status: "confirmed", rule: "CG-DUP-001",
      billLineIds: ["a", "b"], disputedCharge: { key: "line:b", paise: 80000 } }]);
    expect(result.lines.find(row => row.id === "b")?.approved).toBe(0);
    expect(result.waterfall.hospitalDisputablePaise).toBe(80000);
    expect(audit(bill(...rows), terms, {
      duplicateReviews: [{ ...review, sameService: false }],
    }).findings).toEqual([]);
  }
});

it("checks extensions with half-up, tax and discounts and recognizes invoice mismatches", () => {
  const a = { ...line("a", "device", 55), quantity: "0.5" as DecimalQuantity, unitPaise: p(101),
    taxPaise: p(5), taxTreatment: "added" as const, discountPaise: p(1) };
  expect(audit(bill(a)).findings).toEqual([]);
  const result = audit(bill({ ...a, statedAmount: source(58) }), terms);
  expect(result.findings[0]).toMatchObject({ rule: "CG-MATH-001", expectedPaise: 55, recipient: "HOSPITAL" });
  expect(result.waterfall).toMatchObject({ totalBilledPaise: 58, hospitalDisputablePaise: 3, expectedNetPayablePaise: 55 });
  const parsed = parseHospitalBill("Item|Amount\nLab|10\nDiscount  1\nGST  0.50\nGrand Total  9.51");
  expect(audit(parsed.document).findings[0]).toMatchObject({ rule: "CG-MATH-001", expectedPaise: 950 });
});

it("distinguishes missing added tax from an explicit zero before pricing an overcharge", () => {
  const item = { ...line("tax", "device", 11800), quantity: "1" as DecimalQuantity,
    unitPaise: p(10000), taxTreatment: "added" as const };
  const missing = audit(bill(item), terms);
  expect(missing.findings).toMatchObject([{ rule: "CG-MATH-001", status: "review" }]);
  expect(missing.waterfall.hospitalDisputablePaise).toBe(0);
  expect(missing.waterfall.expectedNetPayablePaise).toBeUndefined();
  expect(audit(bill({ ...item, taxPaise: p(0) }), terms).waterfall.hospitalDisputablePaise).toBe(1800);
  expect(audit(bill({ ...item, taxPaise: p(1800) }), terms).findings).toEqual([]);
});

it("nets linked credits once and flags excessive credits", () => {
  const a = line("a", "pharmacy", 100);
  const c = { ...line("c", "pharmacy", 40), kind: "credit" as const, creditForLineId: "a" };
  expect(audit(bill(a, c), terms).waterfall.expectedNetPayablePaise).toBe(60);
  expect(audit(bill(a, { ...c, statedAmount: source(110) })).findings[0]?.rule).toBe("CG-MATH-001");
});

it("separates invoice overstatement from reviewed line corrections and unconfirmed imports", () => {
  const b = { ...bill(line("a", "pharmacy", 120)), statedTotal: source(150) };
  const report = audit(b, terms);
  expect(report.waterfall).toMatchObject({ totalBilledPaise: 150, hospitalDisputablePaise: 30, invoiceOverstatementPaise: 30 });
  expect(report.waterfall.expectedNetPayablePaise).toBeUndefined();
  const partial = audit(b, terms, { incompleteImport: true });
  expect(partial.findings[0]?.status).toBe("review");
  expect(partial.waterfall.hospitalDisputablePaise).toBe(0);
});

it("counts overlapping duplicate and package evidence once and keeps both findings", () => {
  const pkg = { ...line("p", "package"), isPackage: true, pricing: "fixed" as const };
  const a = line("a", "surgeon", 50);
  const b = { ...line("b", "surgeon", 50), packageLineId: "p" };
  const result = audit(bill(pkg, a, b), terms, {
    packageInclusions: [{ packageId: "p", lineId: "b", source: ref }],
    duplicateReviews: [{ originalId: "a", repeatId: "b", sameService: true, source: ref }],
  });
  expect(result.findings.filter(f => f.status === "confirmed").map(f => f.rule)).toEqual(["CG-DUP-001", "CG-PKG-001"]);
  expect(result.waterfall.hospitalDisputablePaise).toBe(50);
});

it("rejects invalid policy money, duplicate IDs and impossible basis points before publishing", () => {
  const a = line("a");
  expect(() => audit(bill(a, a))).toThrow(/duplicate/);
  expect(() => audit(bill(a), { ...terms, roomRentCapPerDayPaise: p(-1) })).toThrow(/paise/);
  expect(() => audit(bill(a), { ...terms, stay: terms.stay.map(s => ({ ...s,
    limit: { kind: "percent", rate: 10001 as import("@claimguard/irdai-catalog").BasisPoints, sumInsured: p(500000) },
  })) })).toThrow(/rate/);
});

it("keeps package exceptions, inclusive periods and unknown schedules distinct", () => {
  const pkg = { ...line("p", "package"), isPackage: true, pricing: "fixed" as const,
    packagePeriod: { from: day, through: day, source: ref } };
  const a = line("a", "surgeon");
  expect(audit(bill(pkg, a)).findings[0]).toMatchObject({ rule: "CG-PKG-001", evidenceStatus: "NEEDS_PACKAGE_SCHEDULE" });
  for (const kind of ["excluded-complication", "non-package-add-on"] as const) {
    expect(audit(bill(pkg, { ...a, packageException: { packageLineId: "p", kind, source: ref } })).findings).toEqual([]);
  }
  expect(audit(bill(pkg, { ...a, serviceDate: "2025-01-02" as IsoDate })).findings).toEqual([]);
  const charge = { ...line("a", "consumable", 300, "Gauze"), packageLineId: "p" };
  const result = audit(bill(pkg, charge), terms, { packageInclusions: [{ packageId: "p", lineId: "a", source: ref }] });
  expect(result.findings.find(f => f.rule === "CG-PKG-001")).toMatchObject({
    status: "confirmed", recipient: "HOSPITAL", citations: [{ list: "III", itemNumber: 8 }],
  });
  expect(result.waterfall.hospitalDisputablePaise).toBe(300);
});

it("rejects damaged balances, unsafe numbers and fabricated registry citations", () => {
  const report = audit(bill(line("a", "consumable", 30, "Gloves (Exam / Nitrile)")));
  for (const n of [NaN, Infinity, -1, 0.5, 29]) {
    expect(() => assertAuditInvariants({ ...report, lines: [{ ...report.lines[0]!, approved: p(n) }] })).toThrow();
  }
  const citation = report.findings[0]!.citations[0]!;
  if (citation.kind !== "irdai-list") throw new Error("Missing list citation");
  citation.itemNumber = 9999;
  expect(() => assertAuditInvariants(report)).toThrow(/unregistered/);
});
