import { expect, it } from "vitest";
import fc from "fast-check";
import { classifyCategory, parseHospitalBill, parseHospitalBillText } from "../src/index.js";
import type { Bill, ImportResult } from "@claimguard/irdai-catalog";

it("keeps conflicting admission evidence unresolved even after a repeated header", () => {
  for (const input of [
    "DOA: 28/05/2024\nAdmission: 29/05/2024\nDOA: 29/05/2024\nRoom 100",
    { admission: "2024-05-28", doa: "2024-05-29", lines: [{ description: "Room", amount: 100 }] },
  ]) {
    const result = parseHospitalBill(input);
    expect(result.document.admission).toBeUndefined();
    expect(result.issues).toContainEqual(expect.objectContaining({ message: "Conflicting admission dates" }));
    expect(result.confidence).toBe("LOW");
  }
});

it("reads single-space dated OCR and keeps named subtotals and discounts separate", () => {
  const result = parseHospitalBillText([
    "Date Particulars Qty Rate Amount", "01/02/2025 Room Rent 1 1000 1000",
    "Pharmacy Sub Total 0", "Discount (10%) 100", "Total Billed Amount 900",
  ]);
  expect(result.document.lines).toMatchObject([{ description: "Room Rent", serviceDate: "2025-02-01" }]);
  expect(result.document.invoiceDiscount?.paise).toBe(10000);
  expect(result.document.declaredTotalPaise).toBe(90000);
  expect(result.unparsedLines).toEqual([]);
});

it("retains explicit identifiers, units and ambiguous catalog candidates", () => {
  const result = parseHospitalBill({
    metadata: { hospitalName: "Example Clinic" },
    lines: [
      { id: "D11", description: "Cotton roll / gauze swab", unit: "piece", unitPaise: 125, amount: 1.25, pricing: "fixed" },
      { id: "D11", description: "Lab", amount: 2 },
    ],
  });
  expect(result.document.hospital).toBe("Example Clinic");
  expect(result.document.lines).toMatchObject([{
    id: "D11", unit: "piece", unitPaise: 125, pricing: "fixed",
    catalogCandidates: [{ list: "III", itemNumber: 8 }, { list: "III", itemNumber: 18 }],
  }]);
  expect(result.unparsedLines[0]?.reason).toMatch(/duplicate/i);
});

it("retains duplicate columns, punctuation, numeric debris and conflicting totals for review", () => {
  const result = parseHospitalBill([
    "??? 123", "345 789", "Item,Amount,Amount", "Room,500,600", "Grand total,500", "Grand total,600",
  ]);
  expect(result.document.lines).toEqual([]);
  expect(result.unparsedLines.map(row => row.lineNumber)).toEqual([1, 2, 4]);
  expect(result.issues[0]?.message).toMatch(/conflicting/i);
  expect(result.document.summaries).toHaveLength(2);
});

it("separates metadata, section breaks, taxes and invoice totals from billed rows", () => {
  const result = parseHospitalBillText([
    "Hospital Name: Synthetic Hospital", "Patient ID: IP-100", "Claim Ref: TEST-42",
    "Admission Date: 03/04/2024", "Discharge Date: 07-Apr-2024",
    "Room Category: Single AC", "Room Rate/Day: Rs. 4,500/-", "Room Charges",
    "Particulars | Qty | Unit Price | Amount", "Room Rent | 2 | 4500 | 9,000.00",
    "Sub Total | | | 9000", "Pharmacy", "Meropenem | 1 | 125.50 | 125.50",
    "Page 1 of 2", "Gross Total: 9,125.50", "Discount: (100.00)",
    "CGST @ 2.5%  12.25", "SGST  12.25", "GST  24.50", "Grand Total  9050.00",
    "Net Payable: ₹9,050.00", "  illegible line 8??  ",
  ]);
  const compatible: ImportResult<Bill> = result;
  expect(compatible.document?.lines).toHaveLength(2);
  expect(result.document).toMatchObject({
    hospital: "Synthetic Hospital", patientRef: "IP-100", claimRef: "TEST-42",
    admission: "2024-04-03", discharge: "2024-04-07", roomCategory: "Single AC",
    roomRatePerDayPaise: 450000, invoiceDiscount: { paise: 10000 }, invoiceTax: { paise: 2450 },
    declaredTotalPaise: 905000, statedTotal: { paise: 905000 },
  });
  expect(result.document.summaries).toHaveLength(8);
  expect(result.document.lines[0]).toMatchObject({ category: "room", quantity: "2", unitPaise: 450000, amountPaise: 900000 });
  expect(result.unparsedLines).toMatchObject([{ lineNumber: 22, text: "  illegible line 8??  ", reason: expect.any(String) }]);
  expect(result.confidence).toBe("LOW");
});

it("handles BOM, quoted CSV, escaped quotes, wrapped lines and fractional quantity", () => {
  const result = parseHospitalBill('\uFEFFItem,Department,Quantity,Rate,Net Amount,Date,Package\r\n' +
    '"Test, ""A""\nkit",Lab,0.5,"2,000","1,000",2025-01-01,No\r\n' +
    'Knee replacement,Package,1,"1,25,000","1,25,000",02/01/2025,Yes');
  expect(result.document.lines).toMatchObject([
    { description: 'Test, "A"\nkit', category: "diagnostics", quantity: "0.5", amountPaise: 100000, isPackage: false },
    { category: "package", isPackage: true, serviceDate: "2025-01-02", amountPaise: 12500000 },
  ]);
  expect(result.confidence).toBe("HIGH");
});

it("recognizes repeated page headers and preserves PDF page locations and missing text", () => {
  const result = parseHospitalBillText([
    { page: 1, lines: ["Description\tHead\tBilled", "Visit\tDoctor\t123.75", "Sub Total\t\t123.75"] },
    { page: 2, lines: ["Description  Amount", "ECG Electrodes  30", "???"] },
    { page: 3, lines: [] },
  ]);
  expect(result.document.lines).toMatchObject([
    { category: "doctor", amountPaise: 12375, confidence: "HIGH" },
    { category: "consumable", amountPaise: 3000, source: { locator: "page 2, line 2" } },
  ]);
  expect(result.unparsedLines[0]?.source.locator).toBe("page 2, line 3");
  expect(result.issues[0]?.message).toMatch(/page 3/);
});

it("converts structured JSON, including paise fields, negatives and evidence", () => {
  const result = parseHospitalBill(JSON.stringify({
    hospital: "Synthetic Clinic", admissionDate: "29-Feb-2024", declaredTotalPaise: 9900,
    items: [
      { item: "Dressing", qty: 1, rate: 100, amount: 100, tariffLinkedToRoom: false },
      { description: "Return", amount: "-1.00" },
      { description: "Tax", amount: 0 },
      { description: "Bad date", date: "31/02/2024", amount: 1 },
    ],
  }));
  expect(result.document).toMatchObject({
    admission: "2024-02-29", declaredTotalPaise: 9900,
    lines: [
      { amountPaise: 10000, tariffLinkedToRoom: false, source: { locator: "/items/0" } },
      { kind: "credit", amountPaise: 100, statedAmount: { raw: "-1.00" } },
    ],
  });
  expect(result.unparsedLines[0]?.reason).toMatch(/date/);
});

it("retains invalid JSON and rejects malformed numeric data without rounding it", () => {
  expect(parseHospitalBill('{"items":[').unparsedLines[0]?.text).toBe('{"items":[');
  const result = parseHospitalBill('[{"description":"A","amount":90071992547409.91},{"description":"B","amount":1.001}]');
  expect(result.document.lines[0]?.amountPaise).toBe(Number.MAX_SAFE_INTEGER);
  expect(result.unparsedLines).toHaveLength(1);
  expect(parseHospitalBill([{ item: "A", amountPaise: 29 }]).document.lines[0]?.statedAmount?.paise).toBe(29);
});

it("accepts a simple OCR amount without inventing quantity or rate", () => {
  const result = parseHospitalBill("Room Rent Rs. 4,500/-\nGloves 2 10.50 21.00");
  expect(result.document.lines).toMatchObject([{ amountPaise: 450000 }, { quantity: "2", unitPaise: 1050, amountPaise: 2100 }]);
  expect(result.document.lines[0]?.quantity).toBeUndefined();
  expect(result.confidence).toBe("MEDIUM");
});

it.each([
  ["ICU bed", "icu"], ["Room Rent", "room"], ["Meropenem inj", "pharmacy"],
  ["Cardiac stent", "implant"], ["Medical device", "device"], ["Nitrile gloves", "consumable"],
  ["MRI brain", "diagnostics"], ["Surgeon fees", "surgeon"], ["Doctor visit", "doctor"],
  ["OT charges", "ot"], ["Procedure fee", "procedure"], ["Admin fee", "other"],
  ["Maternity package", "package"], ["Anaesthetist fees", "anesthetist"],
])("classifies %s as %s", (label, expected) => {
  expect(classifyCategory(label)).toBe(expected);
});

it("preserves malformed numeric rows exactly", () => {
  fc.assert(fc.property(fc.integer(), value => {
    const raw = "Drug | " + value + ".001";
    const result = parseHospitalBill("Description | Amount\n" + raw);
    expect(result.document.lines).toHaveLength(0);
    expect(result.unparsedLines[0]?.text).toBe(raw);
  }), { seed: 51002, numRuns: 100 });
});
