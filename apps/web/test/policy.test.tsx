import { expect, it } from "vitest";
import { makePolicy, policyDefaults, date } from "../src/policy.js";

it("resolves verified percentage caps and applies only explicit whole-claim steps", () => {
  const policy = makePolicy({ ...policyDefaults, confirmed: true, version: "synthetic v1", sumInsured: "4,00,000",
    limit: "percent", roomCap: "1.25", actual: "6,000", capClause: "3", deductible: "500", deductibleClause: "4",
    sublimit: "25000", sublimitClause: "5", copay: "10.25", copayClause: "6",
    edition: "legacy", legacyBasis: "Synthetic schedule, p. 2",
  }, [], date("2023-11-03", "admission"));
  expect(policy.roomRentCapPerDayPaise).toBe(500000);
  expect(policy.stay[0]?.actualRoomRatePerDayPaise).toBe(600000);
  expect(policy.conditions).toMatchObject({ status: "confirmed",
    orderedSteps: [{ kind: "deductible", remaining: 50000 }, { kind: "sub-limit", remaining: 2500000 }, { kind: "co-pay", rate: 1025 }] });
  expect(policy.edition).toMatchObject({ kind: "legacy-override", source: { excerpt: "Synthetic schedule, p. 2" } });
});

it("withholds unconfirmed terms and rejects unsubstantiated legacy overrides", () => {
  expect(makePolicy({ ...policyDefaults, deductible: "500" }, []).conditions.status).toBe("unknown");
  expect(() => makePolicy({ ...policyDefaults, edition: "legacy" }, [])).toThrow(/basis/);
});
