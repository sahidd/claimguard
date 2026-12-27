import { describe, expect, it } from "vitest";
import type { Paise } from "../src/index.js";

describe("policy engine workspace", () => {
  it("uses branded integer paise values in the public contract", () => {
    const amount = 1250 as Paise;

    expect(amount).toBe(1250);
  });
});
