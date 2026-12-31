import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

function syntheticPdf(count = 2) {
  const content = "BT /F1 12 Tf 70 730 Td (Description) Tj 200 0 Td (Amount) Tj -200 -20 Td (Room Rent) Tj 200 0 Td (1000.25) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> >>",
    "<< /Type /Pages /Kids [3 0 R " + Array.from({ length: count - 1 }, (_, i) => (i + 6) + " 0 R").join(" ") + "] /Count " + count + " >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [<< /Subtype /Link /Rect [0 0 50 50] /A << /S /URI /URI (https://example.invalid/) >> >>] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream",
    ...Array(count - 1).fill("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] >>"),
  ];
  let pdf = "%PDF-1.4\n";
  const size = objects.length + 1;
  let xref = "xref\n0 " + size + "\n0000000000 65535 f \n";
  for (const [i, object] of objects.entries()) {
    xref += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += (i + 1) + " 0 obj\n" + object + "\nendobj\n";
  }
  return Buffer.from(pdf + xref + "trailer\n<< /Size " + size + " /Root 1 0 R >>\nstartxref\n" + pdf.length + "\n%%EOF", "ascii");
}

const origin = process.argv[2] ?? "http://127.0.0.1:4177";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await context.newPage();
  const failures = [];
  const requests = [];
  page.on("pageerror", error => failures.push(error.message));
  page.on("dialog", dialog => { failures.push("Unexpected dialog"); void dialog.dismiss(); });
  page.on("request", request => {
    if (/^https?:/.test(request.url())) requests.push(request.url());
  });
  await page.addInitScript(() => {
    window.claimGuardCspViolations = [];
    window.liveUrls = new Set();
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => { const url = create(blob); window.liveUrls.add(url); return url; };
    URL.revokeObjectURL = url => { window.liveUrls.delete(url); revoke(url); };
    document.addEventListener("securitypolicyviolation", event => window.claimGuardCspViolations.push(event.violatedDirective));
    window.print = () => {};
  });
  await page.goto(origin, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Review a hospital claim" }).waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.matches(":focus-visible")), true);
  const initial = requests.length;
  assert.ok(requests.every(url => new URL(url).origin === new URL(origin).origin));
  await context.setOffline(true);
  await page.getByText("Try a sample settlement", { exact: true }).click();
  await page.getByRole("button", { name: "Missing tariff proof" }).click();
  await page.getByRole("checkbox", { name: /I reviewed the imported/ }).check();
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.getByRole("heading", { name: "Audit findings" }).waitFor();
  assert.equal(await page.evaluate(() => !document.documentElement.translate &&
    [...document.querySelectorAll("textarea")].every(field => !field.spellcheck && field.autocomplete === "off")), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const insurer = page.getByRole("heading", { name: "Letter B · Insurer GRO" }).locator("..");
  const started = page.waitForEvent("download");
  await insurer.getByRole("button", { name: "Download .txt" }).click();
  const download = await started;
  assert.match(await readFile(await download.path(), "utf8"), /hospital tariff card/);
  await insurer.getByRole("button", { name: "Print / Save as PDF" }).click();
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator("#root").isVisible(), false);
  assert.match(await page.locator(".print-only").innerText(), /Grievance regarding health insurance/);
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "Clear session" }).click();
  assert.equal(await page.locator(".print-only").count(), 0);
  assert.equal(await page.evaluate(() => window.liveUrls.size), 0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Audit a hospital bill", exact: true }).click();
  const upload = page.getByLabel("Open hospital bill file");
  for (const [name, buffer, expected] of [
    ["large.txt", Buffer.alloc(5 * 1024 * 1024 + 1), /5 MiB/],
    ["large.pdf", Buffer.alloc(20 * 1024 * 1024 + 1), /20 MiB/],
    ["pages.pdf", syntheticPdf(151), /150 pages/],
    ["invalid.txt", Buffer.from([255, 254]), /.+/],
    ["broken.pdf", Buffer.from("%PDF-1.4\ntruncated"), /.+/],
  ]) {
    await upload.setInputFiles({ name, mimeType: "application/octet-stream", buffer });
    await page.getByRole("alert").filter({ hasText: expected }).waitFor({ timeout: 8000 });
    assert.equal(await page.evaluate(() => window.liveUrls.size), 0);
  }
  await page.getByLabel("Open hospital bill file").setInputFiles({
    name: "synthetic.pdf", mimeType: "application/pdf", buffer: syntheticPdf(),
  });
  await page.getByText(/PDF text imported/).waitFor();
  await page.getByText(/No text on page 2/).waitFor();
  assert.equal(await page.locator('a[href*="example.invalid"]').count(), 0);
  assert.equal(await page.evaluate(() => window.liveUrls.size), 0);
  await page.getByRole("checkbox", { name: /I reviewed the imported/ }).check();
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.getByRole("heading", { name: "Audit findings" }).waitFor();
  assert.equal(await page.getByText("₹1,000.25", { exact: true }).count(), 1);
  assert.equal(requests.length, initial);
  assert.deepEqual(failures, []);
  assert.deepEqual(await page.evaluate(() => window.claimGuardCspViolations), []);
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
  assert.deepEqual(await page.evaluate(async () => [await indexedDB.databases(), await caches.keys(),
    await navigator.serviceWorker.getRegistrations()]), [[], [], []]);
  console.log("Preview passed in Edge. 360px keyboard focus and layout, desktop PDF and scanned-page fallback, offline audit and TXT download, print isolation, clear session, and zero runtime HTTP requests or CSP violations.");
} finally {
  await browser.close();
}
