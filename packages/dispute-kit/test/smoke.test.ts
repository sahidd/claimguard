import { describe, expect, it } from "vitest";
import type { DisputeLetters } from "../src/index.js";

describe("dispute kit workspace", () => {
  it("exports separate recipient drafts", () => {
    const letters: Pick<DisputeLetters, "hospital" | "insurer"> = {
      hospital: {
        recipient: "HOSPITAL",
        subject: "Review bill",
        findingIds: [],
        markdown: "",
        plainText: "",
      },
      insurer: {
        recipient: "INSURER_GRO",
        subject: "Review settlement",
        findingIds: [],
        markdown: "",
        plainText: "",
      },
    };

    expect(letters.hospital.recipient).toBe("HOSPITAL");
    expect(letters.insurer.recipient).toBe("INSURER_GRO");
  });
});
