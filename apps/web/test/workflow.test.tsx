// @vitest-environment jsdom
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
  ["2024 billing review", "CG-IRDAI-L4", "Letter B · Insurer information request"],
  ["Legacy 2020 billing review", "IRDAI-2020-07-22", "Letter B · Insurer information request"],
  ["Cuts on exempt items", "CG-PROP-001", "Letter B · Insurer GRO"],
  ["Missing tariff proof", "NEEDS_TARIFF_PROOF", "Letter B · Insurer GRO"],
])("completes the synthetic %s workflow", (title, rule, letter) => {
  render(<App />);
  runSample(title);
  expect(screen.getAllByText(new RegExp(rule)).length).toBeGreaterThan(0);
  expect(screen.getByRole("heading", { name: letter })).toBeTruthy();
  expect(screen.getAllByRole("textbox", { name: "Plain-text draft" })).toHaveLength(2);
  expect(screen.getByRole("table", { name: "Claim-level amounts" })).toBeTruthy();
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
  runSample("Missing tariff proof");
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
  expect(await read(blobs[0]!)).toContain("hospital tariff card");
  expect(await read(blobs[1]!)).toContain("## Clarification and documents requested");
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
