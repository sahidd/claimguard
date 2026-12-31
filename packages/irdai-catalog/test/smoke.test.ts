import { describe, expect, it } from "vitest";
import type { CatalogEntry } from "../src/index.js";

describe("IRDAI catalog workspace", () => {
  it("exposes the documented catalog entry contract", () => {
    const entry = {
      circularVersion: "IRDAI-2020-07-22",
      list: "II",
      itemNumber: 1,
      officialName: "Example room item",
      aliases: [],
      subsumedInto: "room",
      source: { circular: "test", annexure: "I", page: 1, url: "https://example.invalid" },
    } satisfies CatalogEntry;

    expect(entry.subsumedInto).toBe("procedure");
  });
});
