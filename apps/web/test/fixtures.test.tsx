// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/App.js";

vi.mock("../src/pdf-text.js", () => ({ extractPdfText: vi.fn() }));
afterEach(cleanup);

const workflows = [
  { name: "02-procedure-legacy", bill: "tsv", sheet: "json", rule: "CG-IRDAI-L3",
    fields: {}, result: "complete", recovery: "₹0.00" },
  { name: "10-tariff-unknown", bill: "csv", sheet: "csv", rule: "NEEDS_TARIFF_PROOF",
    fields: { "Room rent limit type": "amount", "Daily room limit (INR)": "4000",
      "Actual daily room rate (INR)": "5000", "Room and ICU limit clause": "B.1",
      "Clause for room-linked professional fees": "P.4" },
    result: "partial", recovery: "Unresolved" },
  { name: "18-ordered-benefits", bill: "json", sheet: "json", rule: "CG-MATH-001",
    fields: { "1. Remaining deductible (INR)": "1000", "Deductible clause": "D.1",
      "2. Remaining whole-claim sub-limit (INR)": "8000.05", "Sub-limit clause": "L.1",
      "3. Co-pay (%)": "10", "Co-pay clause": "C.1" },
    result: "complete", recovery: "₹99.99" },
];

it.each(workflows)("imports $name through review, reconciliation and escalation", scenario => {
  const read = (file: string) => readFileSync(resolve("benchmarks/fixtures/cases", scenario.name, file), "utf8");
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Audit bill against TPA settlement" }));
  for (const [label, file] of [
    ["hospital bill", "bill." + scenario.bill], ["tpa settlement", "settlement." + scenario.sheet],
  ] as const) {
    fireEvent.change(screen.getByLabelText("Paste " + label + " or OCR text"), { target: { value: read(file) } });
    fireEvent.click(screen.getByRole("button", { name: "Import " + label + " text" }));
  }
  fireEvent.click(screen.getByText("Enter verified policy terms"));
  for (const [label, value] of Object.entries({ "Policy version": "SYN-v1", ...scenario.fields })) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByLabelText(/I verified the policy terms/));
  fireEvent.click(screen.getByLabelText(/I reviewed the imported/));
  fireEvent.click(screen.getByRole("button", { name: "Run audit" }));
  expect(screen.getByText(new RegExp(scenario.rule), { selector: ".finding-meta" })).toBeTruthy();
  expect(screen.getByText(scenario.result, { selector: "strong" })).toBeTruthy();
  const recovery = screen.getByRole("row", { name: /Potential recovery/ });
  expect(within(recovery).getByRole("cell").textContent).toBe(scenario.recovery);
  const draft = (name: RegExp) => {
    const panel = screen.getByRole("heading", { name }).closest("section")!;
    return (within(panel).getByRole("textbox", { name: "Plain-text draft" }) as HTMLTextAreaElement).value;
  };
  const gro = draft(/Letter B · Insurer GRO/);
  if (scenario.name.startsWith("18")) expect(gro).toContain("₹99.99");
  fireEvent.click(screen.getByLabelText(/Use Bima Bharosa/));
  const escalation = draft(/Letter B · Bima Bharosa/);
  expect(escalation).toContain("To the IRDAI grievance team");
  expect(escalation).toContain(gro);
});
