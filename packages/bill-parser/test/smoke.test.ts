import { describe, expect, it } from "vitest";
import { parseHospitalBill, parseTpaSettlement } from "../src/index.js";

describe("bill parser workspace", () => {
  it("requests review of empty input without manufacturing charges", () => {
    for (const result of [parseHospitalBill(""), parseTpaSettlement([])]) {
      expect(result.confidence).toBe("LOW");
      expect(result.issues[0]?.message).toMatch(/no usable amounts/i);
      expect(result.unparsedLines).toHaveLength(0);
    }
  });
});
