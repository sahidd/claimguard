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

async function keyboardWorkflow(page, comparison) {
  const press = key => page.keyboard.press(key);
  async function tabTo(name) {
    for (let n = 0; n < 65; n++) {
      await press("Tab");
      const found = await page.evaluate(target => {
        const el = document.activeElement;
        const label = el.labels?.[0]?.innerText ?? el.innerText;
        return label?.trim().startsWith(target) && el.matches(":focus-visible") &&
          getComputedStyle(el).outlineStyle !== "none";
      }, name);
      if (found) return;
    }
    assert.fail("Unreachable by keyboard: " + name);
  }
  await tabTo(comparison ? "Audit bill against TPA" : "Audit a hospital bill");
  await press("Enter");
  await page.waitForSelector("#workflow-title:focus");
  await press("Shift+Tab");
  assert.equal(await page.locator("select:focus").inputValue(), comparison ? "settlement" : "bill");
  await tabTo("Paste hospital bill");
  await press("Tab");
  await press("Enter");
  await page.getByRole("alert").filter({ hasText: /Paste text/ }).waitFor();
  await press("Shift+Tab");
  const id = "A".repeat(90);
  await page.keyboard.insertText(JSON.stringify([{ id, description: "Consultation", qty: 1, rate: 10, amount: 12 }]));
  await press("Tab");
  await press("Enter");
  if (comparison) {
    await tabTo("Paste tpa settlement");
    await page.keyboard.insertText("Description,Billed,Approved,Deducted\nConsultation,12,10,2");
    await press("Tab");
    await press("Enter");
  }
  await tabTo("Enter verified policy terms");
  await press("Enter");
  assert.match(await page.getByRole("checkbox", { name: /I verified the policy terms/ }).getAttribute("aria-describedby"), /adjustment-scope/);
  await tabTo("I reviewed the imported");
  await press("Space");
  await press("Tab");
  await press("Enter");
  await page.waitForSelector("#results-title:focus");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("input,textarea,select")]
    .every(field => field.labels.length > 0)), true);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await tabTo("Plain-text draft");
  await tabTo("Download .md");
  const started = page.waitForEvent("download");
  await press("Enter");
  assert.match(await readFile(await (await started).path(), "utf8"), /Hospital Billing Desk/);
  await tabTo("Plain-text draft");
  await tabTo("Clear session");
  await press("Enter");
  await page.waitForSelector("#welcome:focus");
  assert.equal(await page.locator("textarea, .print-only").count(), 0);
}

async function runSample(page, title, rules, insurerTitle) {
  await page.getByRole("button", { name: title, exact: true }).click();
  await page.getByText(/Synthetic sample – not real patient data/).waitFor();
  await runAudit(page);
  for (const rule of rules) {
    await page.locator(".finding-meta").filter({ hasText: rule }).first().waitFor();
  }
  const drafts = page.getByRole("textbox", { name: "Plain-text draft" });
  await page.getByRole("heading", { name: "Letter A · Hospital Billing Desk" }).waitFor();
  await page.getByRole("heading", { name: insurerTitle }).waitFor();
  assert.match(await drafts.nth(0).inputValue(), /Hospital Billing Desk/);
  assert.match(await drafts.nth(1).inputValue(), /Insurer name/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
}

async function runAudit(page) {
  await page.getByRole("checkbox", { name: /I reviewed the imported/ }).check();
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.waitForSelector("#results-title:focus");
}

async function sampleDownload(page, filename) {
  const started = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download " + filename, exact: true }).click();
  const download = await started;
  assert.equal(download.suggestedFilename(), filename);
  return { name: filename, mimeType: "application/json", buffer: await readFile(await download.path()) };
}

function contrast(foreground, background) {
  const luminance = rgb => {
    const channels = rgb.match(/\d+/g).map(n => Number(n) / 255)
      .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

const origin = process.argv[2] ?? "http://127.0.0.1:4177";
const channel = process.env.PLAYWRIGHT_CHANNEL ?? "msedge";
const browser = await chromium.launch({ channel });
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
  const response = await page.goto(origin, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200);
  await page.getByRole("heading", { name: "Review a hospital claim" }).waitFor();
  for (const [selector, parent] of [[".brand", ".top"], [".intro p", "html"],
    ["button.secondary", "button.secondary"], [".start button:not(.secondary)", ".start button:not(.secondary)"],
    [".sample-picker summary", ".sample-picker"]]) {
    const [fg, bg] = await page.locator(selector).first().evaluate((el, selector) =>
      [getComputedStyle(el).color, getComputedStyle(el.closest(selector)).backgroundColor], parent);
    assert.ok(contrast(fg, bg) >= 4.5, selector + " text contrast");
  }
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.matches(":focus-visible")), true);
  const initial = requests.length;
  assert.ok(requests.every(url => new URL(url).origin === new URL(origin).origin));
  await context.setOffline(true);
  await keyboardWorkflow(page, false);
  await keyboardWorkflow(page, true);
  const sampleStart = performance.now();
  await runSample(page, "Sample: bill only", ["CG-DUP-001"], "Letter B · Insurer information request");
  await page.getByRole("button", { name: "Back to start" }).click();
  await runSample(page, "Sample: bill + TPA settlement",
    ["CG-PKG-001", "CG-MATH-001", "CG-PROP-001", "CG-TPA-UNCITED-001"], "Letter B · Insurer GRO");
  console.log("Both judge samples opened their findings and letters offline in " +
    ((performance.now() - sampleStart) / 1000).toFixed(1) + " seconds of browser automation.");
  if (process.env.CLAIMGUARD_RESULTS_SCREENSHOT) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator("#results-title").evaluate(heading => heading.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: process.env.CLAIMGUARD_RESULTS_SCREENSHOT, animations: "disabled" });
    await page.setViewportSize({ width: 360, height: 800 });
  }
  assert.equal(await page.evaluate(() => document.documentElement.translate), false, "Document translation is disabled");
  const textareas = page.locator("textarea");
  assert.ok(await textareas.count() > 0);
  const settings = await textareas.evaluateAll(fields => fields.map(field => ({
    spellcheck: field.spellcheck,
    autocomplete: field.getAttribute("autocomplete"),
  })));
  for (const field of settings) {
    assert.deepEqual(field, { spellcheck: false, autocomplete: "off" });
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const insurer = page.getByRole("heading", { name: "Letter B · Insurer GRO" }).locator("..");
  const started = page.waitForEvent("download");
  await insurer.getByRole("button", { name: "Download .txt" }).click();
  const download = await started;
  assert.match(await readFile(await download.path(), "utf8"), /clause P\.4/);
  await insurer.getByRole("button", { name: "Print / Save as PDF" }).click();
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator("#root").isVisible(), false);
  assert.match(await page.locator(".print-only").innerText(), /Grievance regarding health insurance/);
  await page.emulateMedia({ media: "screen" });
  await page.getByRole("button", { name: "Clear session" }).click();
  assert.equal(await page.locator(".print-only").count(), 0);
  assert.equal(await page.evaluate(() => window.liveUrls.size), 0);
  const duplicateBill = await sampleDownload(page, "sample-duplicate-bill.json");
  const packageBill = await sampleDownload(page, "sample-package-bill.json");
  const packageSettlement = await sampleDownload(page, "sample-package-settlement.json");
  await page.getByRole("button", { name: "Audit a hospital bill", exact: true }).click();
  await page.getByLabel("Open hospital bill file").setInputFiles(duplicateBill);
  await page.getByText("File imported.", { exact: true }).waitFor();
  await runAudit(page);
  await page.locator(".finding-meta").filter({ hasText: "CG-DUP-001" }).first().waitFor();
  await page.getByRole("button", { name: "Back to start" }).click();
  await page.getByRole("button", { name: "Audit bill against TPA settlement", exact: true }).click();
  await page.getByLabel("Open hospital bill file").setInputFiles(packageBill);
  await page.getByLabel("Open tpa settlement file").setInputFiles(packageSettlement);
  await page.getByRole("heading", { name: "TPA settlement review" }).waitFor();
  await runAudit(page);
  await page.locator(".finding-meta").filter({ hasText: "CG-PROP-001" }).first().waitFor();
  await page.getByRole("heading", { name: "Letter B · Insurer GRO" }).waitFor();
  await page.getByRole("button", { name: "Back to start" }).click();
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
  console.log(`Preview passed in ${channel}. Both keyboard workflows at 360px, control labels, contrast, PDF limits and inert actions, offline TXT and Markdown exports, isolated print, revoked URLs, and zero runtime HTTP requests or stored documents.`);
} finally {
  await browser.close();
}
