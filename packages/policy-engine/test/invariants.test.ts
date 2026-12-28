import fc from "fast-check";
import { expect, it } from "vitest";
import type { BasisPoints, PolicyTerms } from "@claimguard/irdai-catalog";
import { auditBillVsTpaSettlement, auditHospitalBill, assertAuditInvariants } from "../src/index.js";
import { bill, clause, entry, line, linked, p, sheet, source, terms } from "./fixtures.js";

const amount = fc.integer({ min: 0, max: 100000000 });
const row = fc.record({
  category: fc.constantFrom("doctor", "surgeon", "nursing", "pharmacy", "device", "room", "icu", "diagnostics", "consumable"),
  billed: amount, cut: amount, linked: fc.boolean(),
  kind: fc.constantFrom("proportionate", "co-pay", "deductible", "sub-limit", "room-cap", "exclusion"),
  invalid: fc.boolean(),
} as const);

it("conserves paise deterministically for 750 mixed policies, bills and TPA statements", () => {
  fc.assert(fc.property(fc.array(row, { minLength: 1, maxLength: 10 }), amount, amount, amount,
    fc.integer({ min: 0, max: 10000 }), (rows, cap, deductible, limit, rate) => {
      const policy: PolicyTerms = { ...terms, roomRentCapPerDayPaise: p(cap), icuCapPerDayPaise: p(limit),
        conditions: { status: "confirmed", orderedSteps: [
          { id: "d", kind: "deductible", remaining: p(deductible), source: clause, scope: "claim" },
          { id: "s", kind: "sub-limit", remaining: p(limit), source: clause, scope: "claim" },
          { id: "c", kind: "co-pay", rate: rate as BasisPoints, source: clause, scope: "claim" },
        ] } };
      const lines = rows.map((r, i) => linked(line(String(i), r.category, r.billed), r.linked));
      const b = bill(...lines);
      const settlement = sheet(...rows.map((r, i) => {
        const e = entry(lines[i]!, r.invalid ? r.cut : Math.min(r.cut, r.billed), r.kind);
        return r.invalid ? { ...e, approved: source(r.billed + 1) } : e;
      }));
      const result = auditBillVsTpaSettlement(b, settlement, policy);
      assertAuditInvariants(result);
      assertAuditInvariants(auditHospitalBill(b, policy));
      expect(JSON.stringify(result)).toBe(JSON.stringify(auditBillVsTpaSettlement(b, settlement, policy)));
    }), { numRuns: 750, seed: 43117 });
});

it("independently checks 500 complete waterfalls including exact residuals and recovery", () => {
  fc.assert(fc.property(fc.array(amount, { minLength: 1, maxLength: 8 }), amount, amount,
    fc.integer({ min: 0, max: 10000 }), (charges, deductible, cap, rate) => {
      const policy: PolicyTerms = { ...terms, conditions: { status: "confirmed", orderedSteps: [
        { id: "d", kind: "deductible", remaining: p(deductible), scope: "claim", source: clause },
        { id: "s", kind: "sub-limit", remaining: p(cap), scope: "claim", source: clause },
        { id: "c", kind: "co-pay", rate: rate as BasisPoints, scope: "claim", source: clause },
      ] } };
      const lines = charges.map((value, i) => line(String(i), "device", value));
      const result = auditBillVsTpaSettlement(bill(...lines),
        sheet(...lines.map((l, i) => entry(l, charges[i]!, "deductible", "4.2"))), policy);
      const base = Math.min(cap, Math.max(0, charges.reduce((a, b) => a + b, 0) - deductible));
      const expected = base - Number((BigInt(base) * BigInt(rate) + 5000n) / 10000n);
      expect(result.reconciliation.status).toBe("complete");
      expect(result.waterfall.potentialRecoveryPaise).toBe(expected);
      expect(result.lines.reduce((total, l) => total + l.approved, 0)).toBe(expected);
      assertAuditInvariants(result);
    }), { numRuns: 500, seed: 43118 });
});
