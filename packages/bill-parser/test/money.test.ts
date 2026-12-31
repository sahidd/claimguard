import { expect, it } from "vitest";
import fc from "fast-check";
import { parseMoneyToPaise } from "../src/index.js";

it.each([
  ["₹1,25,000.50", 12500050], ["Rs. 4,500/-", 450000], ["INR 99.99", 9999],
  ["(1,200.00)", -120000], ["Rs -1.50", -150], ["-₹1,250", -125000],
  ["12,34,567", 123456700], ["125,000.50", 12500050], ["0.01", 1],
  ["0.29", 29], ["1.1", 110], ["0", 0], ["90071992547409.91", Number.MAX_SAFE_INTEGER],
] as const)("converts %s to exact paise", (text, expected) => {
  expect(parseMoneyToPaise(text)).toBe(expected);
});

it.each([
  "", " ", "-", "1,23", "1,00,0", "123,45,678", "9.999", "99..0", "4,56,789.0.0",
  "1 200", "-(-123)", "(+20)", "1e3", "INR INR 1", "200 USD", "NaN", "Infinity",
  "90071992547409.92", "₹", "12.00 DR", "1.2.3", "12-2", "1,2,3", "12.00/-/-",
])("rejects malformed or unsafe amounts %s", text => {
  expect(parseMoneyToPaise(text)).toBeNull();
});

it("round trips signed minor units across Indian and international grouping", () => {
  fc.assert(fc.property(fc.integer({ min: -2_000_000_000, max: 2_000_000_000 }), paise => {
    for (const locale of ["en-IN", "en-US"]) {
      const whole = Math.floor(Math.abs(paise) / 100).toLocaleString(locale);
      const decimal = String(Math.abs(paise) % 100).padStart(2, "0");
      expect(parseMoneyToPaise((paise < 0 ? "-" : "") + whole + "." + decimal)).toBe(paise);
    }
  }), { seed: 51003, numRuns: 100 });
});
