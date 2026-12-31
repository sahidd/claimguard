import { expect, it } from "vitest";
import fc from "fast-check";
import { parseHospitalBill, parseMoneyToPaise, parseTpaSettlement } from "../src/index.js";

it("rejects duplicate JSON amounts even when key spelling is escaped", () => {
  for (const parse of [parseHospitalBill, parseTpaSettlement]) {
    const raw = '[{"description":"Test","amount":1,"\\u0061mount":2}]';
    expect(parse(raw)).toMatchObject({ confidence: "LOW", unparsedLines: [{ text: raw }] });
  }
  expect(parseMoneyToPaise("+" + " ".repeat(100000) + "x")).toBeNull();
});

it("keeps malformed CSV, truncated JSON and hostile nested fields recoverable", () => {
  fc.assert(fc.property(fc.string({ maxLength: 80 }), fc.jsonValue(), (text, nested) => {
    const row = JSON.stringify({ description: text, amount: nested, constructor: text, ["__proto__"]: nested });
    for (const parse of [parseHospitalBill, parseTpaSettlement]) {
      expect(parse("[" + row).confidence).toBe("LOW");
      expect(parse('Description,Amount\n"unclosed,' + text.replace(/[\r\n"]/g, " ")).confidence).toBe("LOW");
      const result = parse("[" + row + "]");
      expect(result).toEqual(parse("[" + row + "]"));
      expect(Object.hasOwn(Object.prototype, "amount")).toBe(false);
    }
  }), { seed: 61001, numRuns: 250 });
});
