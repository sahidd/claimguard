// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../src/App.js";

vi.mock("../src/pdf-text.js", () => ({ extractPdfText: vi.fn() }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function runSample(title: string) {
  fireEvent.click(screen.getByRole("button", { name: title }));
  const run = screen.getByRole("button", { name: "Run audit" }) as HTMLButtonElement;
  expect(run.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed the imported/ }));
  fireEvent.click(run);
  expect(screen.getByRole("heading", { name: "Audit findings" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Dispute letters" })).toBeTruthy();
}

it.each([
  ["Sample: bill only", ["CG-DUP-001"], "Letter B · Insurer information request"],
  ["Sample: bill + TPA settlement", ["CG-PKG-001", "CG-MATH-001", "CG-PROP-001", "CG-TPA-UNCITED-001"], "Letter B · Insurer GRO"],
  ["Sample: List I coverage", ["CG-IRDAI-L1"], "Letter B · Insurer information request"],
  ["Sample: List II room charge", ["CG-IRDAI-L2"], "Letter B · Insurer information request"],
])("completes the synthetic %s workflow", (title, rules, letter) => {
  render(<App />);
  if (title.startsWith("Sample: List")) fireEvent.click(screen.getByText("More samples for IRDAI catalog findings"));
  runSample(title);
  expect(screen.getByText(/Synthetic sample – not real patient data/)).toBeTruthy();
  for (const rule of rules) {
    expect(screen.getAllByText(new RegExp(rule), { selector: ".finding-meta" }).length).toBeGreaterThan(0);
  }
  expect(screen.getByRole("heading", { name: "Letter A · Hospital Billing Desk" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: letter })).toBeTruthy();
  expect(screen.getAllByRole("textbox", { name: "Plain-text draft" })).toHaveLength(2);
  expect(screen.getByRole("table", { name: "Claim-level amounts" })).toBeTruthy();
});

it.each([
  ["Sample: bill only", "sample-duplicate-bill.json", "16-reverse-duplicates/bill.json", "Paste hospital bill or OCR text"],
  ["Sample: bill + TPA settlement", "sample-package-bill.json", "11-overlapping-requests/bill.json", "Paste hospital bill or OCR text"],
  ["Sample: bill + TPA settlement", "sample-package-settlement.json", "11-overlapping-requests/settlement.json", "Paste tpa settlement or OCR text"],
])("loads the same fixture offered as %s / %s", (title, filename, fixture, textbox) => {
  render(<App />);
  const expected = readFileSync("benchmarks/fixtures/cases/" + fixture, "utf8");
  const link = screen.getByRole("link", { name: "Download " + filename });
  expect(link.getAttribute("download")).toBe(filename);
  expect(decodeURIComponent(link.getAttribute("href")!.split(",")[1]!)).toBe(expected);
  fireEvent.click(screen.getByRole("button", { name: title }));
  expect((screen.getByRole("textbox", { name: textbox }) as HTMLTextAreaElement).value).toBe(expected.replace(/\r\n/g, "\n"));
});

it.each(["hospital bill", "tpa settlement"])("removes the sample policy when replacing the %s", label => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Sample: bill + TPA settlement" }));
  const example = screen.getByRole("textbox", { name: "Paste " + label + " or OCR text" });
  const loaded = (example as HTMLTextAreaElement).value;
  fireEvent.change(example, { target: { value: loaded + "\n" } });
  fireEvent.click(screen.getByRole("button", { name: "Import " + label + " text" }));
  fireEvent.click(screen.getByText("Enter verified policy terms"));
  expect((screen.getByLabelText("Policy version") as HTMLInputElement).value).toBe("");
  expect((screen.getByRole("checkbox", { name: /I verified the policy terms/ }) as HTMLInputElement).checked).toBe(false);
});

it("exports both UTF-8 formats and revokes downloads when the session is cleared", async () => {
  const blobs: Blob[] = [];
  const urls: string[] = [];
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: (blob: Blob) => { blobs.push(blob); return "blob:synthetic/" + blobs.length; },
    revokeObjectURL: (url: string) => urls.push(url),
  }));
  const link = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<App />);
  runSample("Sample: bill + TPA settlement");
  const letter = screen.getByRole("heading", { name: "Letter B · Insurer GRO" }).closest("section")!;
  fireEvent.click(within(letter).getByRole("button", { name: "Download .txt" }));
  fireEvent.click(within(letter).getByRole("button", { name: "Download .md" }));
  expect(link).toHaveBeenCalledTimes(2);
  async function read(blob: Blob) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob, "utf-8");
    });
  }
  expect(blobs.map(blob => blob.type)).toEqual(["text/plain;charset=utf-8", "text/markdown;charset=utf-8"]);
  expect(await read(blobs[0]!)).toContain("P.4");
  expect(await read(blobs[1]!)).toContain("## Confirmed findings");
  fireEvent.click(screen.getByRole("checkbox", { name: /Use Bima Bharosa/ }));
  expect(screen.getByRole("heading", { name: /Bima Bharosa escalation/ })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Clear session" }));
  expect(urls).toEqual(["blob:synthetic/1", "blob:synthetic/2"]);
  expect(screen.queryByRole("heading", { name: "Audit findings" })).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Session cleared.");
  expect(document.activeElement?.id).toBe("welcome");
});

it("keeps imported markup inert and accepts row edits before audit", () => {
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Audit a hospital bill" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Paste hospital bill or OCR text" }), {
    target: { value: "Description|Amount\n<img src=bad>|1.00\nUnreadable ??" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Import hospital bill text" }));
  expect(screen.getByText("Unreadable ??")).toBeTruthy();
  expect(document.querySelector("img")).toBeNull();
  const summary = screen.getByText(/line-1 · <img/);
  fireEvent.click(summary);
  fireEvent.change(screen.getByRole("textbox", { name: "Bill description line-1" }), { target: { value: "Corrected charge" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed the imported/ }));
  fireEvent.click(screen.getByRole("button", { name: "Run audit" }));
  expect(screen.getByText("Confirm incomplete or low-confidence imports.")).toBeTruthy();
});
