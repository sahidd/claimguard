import { describe, expect, it } from "vitest";
import fc from "fast-check";

describe("money invariant benchmark plumbing", () => {
  it("can assert a generated approved and deducted balance", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1_000_000_000 }), fc.integer({ min: 0, max: 1_000_000_000 }), (billed, proposedDeduction) => {
        const deducted = Math.min(proposedDeduction, billed);
        const approved = billed - deducted;

        expect(approved + deducted).toBe(billed);
      }),
      { seed: 51004, numRuns: 100 },
    );
  });
});
