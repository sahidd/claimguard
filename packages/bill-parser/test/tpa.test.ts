import { expect, it } from "vitest";
import type { ImportResult, TpaSettlement } from "@claimguard/irdai-catalog";
import { parseTpaSettlement, parseTpaSettlementText } from "../src/index.js";

it("handles abbreviated columns, placeholder clauses and conflicting totals", () => {
  const result = parseTpaSettlementText([
    "Head | Claimed Amt | Allowed Amount | Deduction Amt | Reason | Clause",
    "OT | 1500 | 1200 | 300 | Sub-limit | N/A",
    "OT Sub Total | 1500 | 1200 | 300 | |",
    "Total | 2000 | 1700 | 300 | |",
    "Total Approved: 1800",
  ]);
  expect(result.document.entries).toMatchObject([{ billedPaise: 150000, approvedPaise: 120000, deductedPaise: 30000 }]);
  expect(result.document.entries[0]?.citedClause).toBeUndefined();
  expect(result.issues).toHaveLength(1);
  expect(result.issues[0]?.message).toMatch(/conflicting/i);
  expect(result.unparsedLines).toEqual([]);
});

it("distinguishes deduction-only JSON from billed amounts and retains explicit references", () => {
  const result = parseTpaSettlement('{"deductions":[{"id":"S1","head":"Lab","billLineRefs":["B1"],"amount":0.29,"kind":"co-pay"}]}');
  expect(result.document.entries).toMatchObject([{
    id: "S1", billLineRefs: ["B1"], deductedPaise: 29, deductionCategory: "CO_PAY",
  }]);
  expect(result.document.entries[0]?.billedPaise).toBeUndefined();
});

it("preserves conflicting TPA totals and correctly distinguishes reported reasons and clauses", () => {
  const result = parseTpaSettlementText([
    "Medi Assist", "Claim No: SYN-123", "Settlement Date: 16-Mar-2025",
    "Head | Claimed | Admissible | Disallowed | Remarks",
    "Medicines | 10,000 | 8000 | 2000 | Proportionate room rent cut per Policy Clause 4.1(i)",
    "Consumables | 550 | 500 | 50 | Non-payable IRDAI List I, Item 56",
    "Sub Total | 10550 | 8500 | 2050 |",
    "Consultation | 500 | 400 | 100 | Arbitrary adjustment",
    "Grand Total | 11050 | 8900 | 2151 |", "Page 1 of 1",
  ]);
  const compatible: ImportResult<TpaSettlement> = result;
  expect(compatible.document?.entries).toHaveLength(3);
  expect(result.document).toMatchObject({
    reference: "SYN-123", issued: "2025-03-16",
    stated: { billed: { paise: 1105000 }, approved: { paise: 890000 }, deducted: { paise: 215100 } },
  });
  expect(result.document.entries[0]).toMatchObject({
    billedPaise: 1000000, approvedPaise: 800000, deductedPaise: 200000,
    deductionReason: "Proportionate room rent cut per Policy Clause 4.1(i)",
    deductionCategory: "PROPORTIONATE_ROOM_RENT", citedClause: "Policy Clause 4.1(i)",
    deductions: [{ kind: "proportionate", reportedCitation: "Policy Clause 4.1(i)" }],
  });
  expect(result.document.entries[1]).toMatchObject({
    deductionCategory: "NON_PAYABLE_ITEM", citedClause: "IRDAI List I, Item 56",
  });
  expect(result.document.entries[2]?.citedClause).toBeUndefined();
  expect(result.unparsedLines).toEqual([]);
});

it.each([
  ["Vidal", "Co-Pay 10%", "CO_PAY", "co-pay"],
  ["FHPL", "Annual deductible", "DEDUCTIBLE", "deductible"],
  ["Paramount", "Sub-limit cap", "SUB_LIMIT", "sub-limit"],
  ["Star Health", "Non-medical", "NON_PAYABLE_ITEM", "exclusion"],
  ["HDFC ERGO", "Others", "UNCITED_OR_OTHER", "other"],
])("accepts synthetic %s-style deductions with omitted citations", (tpa, reason, category, kind) => {
  const result = parseTpaSettlement(tpa + "\nExpense Head\tDeduction Amount\tReason\nRoom\t125.25\t" + reason);
  expect(result.document.entries[0]).toMatchObject({
    description: "Room", deductionCategory: category, deductions: [{ kind, amount: { paise: 12525 } }],
  });
  expect(result.document.entries[0]?.approvedPaise).toBeUndefined();
  expect(result.confidence).toBe("HIGH");
});

it("reads CSV quoted reasons, blank cells, clause columns and malformed rows", () => {
  const result = parseTpaSettlement('\uFEFFDescription,Billed,Approved,Deducted,Reason,Clause\n' +
    'Surgeon,"1,20,000",100000,20000,"Sub-limit, surgery",3.2\n' +
    'ICU,1000,1000,0,,\nWoops,1o00,10,0,,\n???');
  expect(result.document.entries[0]).toMatchObject({
    billedPaise: 12000000, citedClause: "3.2", deductionReason: "Sub-limit, surgery",
  });
  expect(result.document.entries[1]?.deductedPaise).toBe(0);
  expect(result.unparsedLines.map(row => row.lineNumber)).toEqual([4, 5]);
  expect(result.confidence).toBe("LOW");
});

it("keeps structured JSON deductions and raw reported amounts", () => {
  const result = parseTpaSettlement({
    reference: "TEST", stated: { billed: { raw: "1000" }, approvedPaise: 85000 },
    entries: [
      { head: "ICU", billedPaise: 100000, approved: 850, deductions: [
        { amount: 100, reason: "Co-pay", reportedCitation: "Clause 5" },
        { amountPaise: 5000, reason: "Deductible" },
      ] },
    ],
  });
  expect(result.document.stated.approved?.paise).toBe(85000);
  expect(result.document.entries[0]?.deductions).toMatchObject([
    { amount: { paise: 10000 }, kind: "co-pay", reportedCitation: "Clause 5" },
    { amount: { paise: 5000 }, kind: "deductible" },
  ]);
  expect(result.document.entries[0]?.deductedPaise).toBeUndefined();
});

it("recognizes headerless OCR and leaves missing totals unresolved", () => {
  const result = parseTpaSettlementText("Room Rent 5000 4000 1000 Pro-rata room rent\nCo-pay 500\nDeductible 100");
  expect(result.document.entries).toMatchObject([
    { deductionCategory: "PROPORTIONATE_ROOM_RENT", billedPaise: 500000, deductedPaise: 100000 },
    { deductionCategory: "CO_PAY", deductedPaise: 50000 },
    { deductionCategory: "DEDUCTIBLE", deductedPaise: 10000 },
  ]);
  expect(result.document.stated).toEqual({});
});
