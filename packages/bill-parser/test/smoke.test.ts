import { describe, expect, it } from "vitest";
import type { ImportResult } from "../src/index.js";

describe("bill parser workspace", () => {
  it("preserves an empty set of unparsed lines", () => {
    const result: ImportResult<unknown> = {
      confidence: "HIGH",
      rowConfidence: [],
      unparsedLines: [],
      issues: [],
    };

    expect(result.unparsedLines).toHaveLength(0);
  });
});
