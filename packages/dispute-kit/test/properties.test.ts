import fc from "fast-check";
import { expect, it } from "vitest";
import { auditBillVsTpaSettlement } from "@claimguard/policy-engine";
import type { PolicyTerms } from "@claimguard/policy-engine";
import { bill, clause, entry, line, linked, p, ref, sheet, terms } from "../../policy-engine/test/fixtures.js";
import { buildDisputeLetters } from "../src/index.js";

it("preserves routing, citation provenance, money bounds and determinism for 600 generated audits", () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 100000000 }), fc.integer({ min: 0, max: 1000000 }),
    fc.integer({ min: 0, max: 500000 }), fc.integer({ min: 0, max: 100000000 }),
    fc.array(fc.integer({ min: 1, max: 14 }), { maxLength: 16 }), fc.boolean(),
    (billed, cut, cap, remaining, selected, legacy) => {
      const a = linked(line("a", "doctor", billed, "Visit")), b = linked(line("b", "doctor", billed, "Visit"));
      const room = line("r", "room", 500000);
      const ward = line("w", "consumable", 200, "Handwash");
      const policy: PolicyTerms = { ...terms, roomRentCapPerDayPaise: p(cap),
        conditions: { status: "confirmed", orderedSteps: [
          { id: "ded", kind: "deductible", scope: "claim", remaining: p(remaining), source: clause },
        ] } };
      const report = auditBillVsTpaSettlement(bill(a, b, room, ward),
        sheet(entry(a, Math.min(cut, billed), "proportionate", "4.2"), entry(b, 0), entry(room, 0), entry(ward, 0)), policy, {
          ...(legacy && { edition: { kind: "legacy-override", version: "IRDAI-2020-07-22", source: ref } }),
          duplicateReviews: [{ originalId: a.id, repeatId: b.id, sameService: legacy, source: ref }],
        });
      const options = { selectedFindingIds: selected.map(id => "finding-" + id) };
      const result = buildDisputeLetters(report, options);
      expect(JSON.stringify(result)).toBe(JSON.stringify(buildDisputeLetters(report, options)));
      for (const draft of Object.values(result)) {
        const expected = report.findings.filter(f => f.exportable && f.recipient === draft.recipient &&
          options.selectedFindingIds.includes(f.id));
        expect(draft.findingIds).toEqual(expected.map(f => f.id));
        const cap = draft.recipient === "HOSPITAL" ? report.waterfall.hospitalDisputablePaise :
          report.reconciliation.status === "complete" ? report.waterfall.insurerDisputablePaise ?? 0 : 0;
        const requested = draft.requestedPaise ?? 0;
        expect(Number.isSafeInteger(requested) && requested >= 0 && requested <= cap).toBe(true);
        for (const finding of expected) for (const citation of finding.citations) {
          if (citation.kind !== "irdai-list") continue;
          expect(draft.markdown).toContain("List " + citation.list + ", Item " + citation.itemNumber);
          expect(draft.markdown).toContain(citation.sourceUrl);
        }
      }
      expect(result.hospital.findingIds.some(id => result.insurer.findingIds.includes(id))).toBe(false);
    }), { numRuns: 600, seed: 44204 });
});
