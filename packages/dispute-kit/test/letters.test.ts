import { expect, it } from "vitest";
import { auditHospitalBill, auditBillVsTpaSettlement } from "@claimguard/policy-engine";
import { bill, entry, line, linked, ref, sheet, source, terms } from "../../policy-engine/test/fixtures.js";
import { buildDisputeLetters } from "../src/index.js";
import { formatInr } from "../src/render.js";

function hospitalReport(legacy = false) {
  const pkg = { ...line("package", "package"), isPackage: true, pricing: "fixed" as const };
  const first = line("first", "surgeon", 12345678, "Surgeon visit");
  const repeated = { ...first, id: "repeat", source: { documentId: "bill", locator: "row 9" }, packageLineId: pkg.id };
  const items = [pkg, first, repeated, line("swab", "consumable", 99, "Gauze"), line("gloves", "consumable", 30, "Gloves (Exam / Nitrile)")];
  return auditHospitalBill(bill(...items), terms, {
    ...(legacy && { edition: { kind: "legacy-override", version: "IRDAI-2020-07-22", source: ref } }),
    duplicateReviews: [{ originalId: first.id, repeatId: repeated.id, sameService: true, source: ref }],
    packageInclusions: [{ packageId: pkg.id, lineId: repeated.id, source: ref }],
  });
}

function settlementReport() {
  const a = linked(line("a", "doctor", 50000, "Consultation"));
  const b = linked(line("b", "surgeon", 50000, "Surgical consultation"));
  const c = line("c", "pharmacy", 125, "Synthetic medicine");
  const invoice = bill(a, b, { ...c, statedAmount: source(125) });
  return auditBillVsTpaSettlement(invoice, sheet(
    entry(a, 15000, "proportionate", "Clause 4.2"),
    entry(b, 17000, "proportionate", "Clause 4.2"),
    entry(c, 10, "co-pay"),
  ), terms);
}

it("routes findings once, hides dashboard classifications and keeps review separate", () => {
  const report = hospitalReport();
  const { hospital, insurer } = buildDisputeLetters(report);
  expect(hospital.recipient).toBe("HOSPITAL");
  expect(insurer.recipient).toBe("INSURER_GRO");
  expect(insurer.findingIds).toEqual([]);
  expect(insurer.requestedPaise).toBeUndefined();
  expect(insurer.plainText).toMatch(/No disputable items were found/);
  expect(hospital.findingIds).toEqual(report.findings.filter(f => f.exportable).map(f => f.id));
  expect(hospital.plainText).toMatch(/Confirmed findings[\s\S]+Clarification and documents requested/);
  expect(hospital.requestedPaise).toBe(12345678);
});

it("applies the selection before counting and counts duplicate and package corrections once", () => {
  const report = hospitalReport();
  const id = report.findings.find(f => f.rule === "CG-PKG-001")!.id;
  expect(buildDisputeLetters(report, { selectedFindingIds: ["unknown", id, id] }).hospital)
    .toMatchObject({ findingIds: [id], requestedPaise: 12345678 });
  const review = report.findings.find(f => f.status === "review" && f.exportable)!;
  expect(buildDisputeLetters(report, { selectedFindingIds: [review.id] }).hospital.requestedPaise).toBeUndefined();
  expect(buildDisputeLetters(report, { selectedFindingIds: [] }).hospital.findingIds).toEqual([]);
});

it("preserves exact catalog coordinates while labelling historical references", () => {
  for (const legacy of [false, true]) {
    const report = hospitalReport(legacy);
    const draft = buildDisputeLetters(report).hospital;
    const citation = report.findings.find(f => f.rule === "CG-IRDAI-L3")!.citations[0]!;
    if (citation.kind !== "irdai-list") throw new Error("Expected a catalog citation");
    const label = legacy ? "Reference pending applicability review" : "Historical reference";
    expect(draft.markdown).toContain(label + " — " + citation.circular + ", " + citation.circularVersion +
      ", Annexure " + citation.annexure + ", List " + citation.list + ", Item " + citation.itemNumber +
      ", page " + citation.page + " — " + citation.sourceUrl);
    expect(draft.markdown).toContain("Audit edition — " + report.catalogVersion);
  }
});

it("counts only selected, quantified insurer findings and preserves the clause and escalation paths", () => {
  const report = settlementReport();
  const findings = report.findings.filter(f => f.rule === "CG-PROP-003");
  expect(findings).toHaveLength(2);
  const letters = buildDisputeLetters(report, { selectedFindingIds: [findings[1]!.id] });
  expect(letters.hospital.findingIds).toEqual([]);
  expect(letters.insurer).toMatchObject({ requestedPaise: 7000, findingIds: [findings[1]!.id] });
  expect(letters.insurer.markdown).toContain("Policy version v1, clause 4.2");
  expect(letters.insurer.markdown).toContain("https://bimabharosa.irdai.gov.in");
  expect(letters.insurer.markdown).toContain("Insurance Ombudsman");
  const item = line("d", "doctor");
  const partial = auditBillVsTpaSettlement(bill(item), sheet(entry(item, 100)), terms);
  expect(buildDisputeLetters(partial).insurer.requestedPaise).toBeUndefined();
  expect(buildDisputeLetters(partial).insurer.markdown).toContain("hospital tariff card for the room category");
});

it("renders clean, equivalent Markdown and plain text with explicit options and placeholders", () => {
  const { hospital } = buildDisputeLetters(hospitalReport(), { patientName: "Synthetic Patient", letterDate: "2025-01-01" });
  expect(hospital.plainText).toContain("[Policy number]");
  expect(hospital.plainText).toContain("[Admission date]");
  expect(hospital.plainText).toContain("2025-01-01");
  expect(hospital.plainText).toContain("₹1,23,456.78");
  const normalize = (str: string) => str.replace(/^(?:## |- |• )/gm, "").replace(/\\([\[\]|])/g, "$1").replace(/\s+/g, " ").trim();
  expect(normalize(hospital.plainText)).toBe(normalize(hospital.markdown));
});

it("neutralizes links, markdown, HTML and control characters in imported fields", () => {
  const payload = "<img src=x>\n## PAY [link](https://evil.example) **urgent**" + "\u202e";
  const row = { ...line("x", "pharmacy", 200, payload), quantity: "1" as never, unitPaise: source(100).paise };
  const { hospital } = buildDisputeLetters(auditHospitalBill(bill(row), terms), { patientName: payload });
  expect(hospital.markdown).toContain("\\<img src=x\\>");
  expect(hospital.markdown).toContain("\\[link\\]");
  expect(hospital.markdown).not.toMatch(/https:\/\/evil|<img[^\\]*>|^## PAY|\u202e/m);
  expect(hospital.plainText).not.toContain("https://evil");
});

it.each([[0, "₹0.00"], [9, "₹0.09"], [12345678, "₹1,23,456.78"],
  [1234567890, "₹1,23,45,678.90"]] as const)("formats %d paise with Indian grouping", (paise, expected) => {
  expect(formatInr(paise)).toBe(expected);
});

it("asks for evidence without asserting review-only corrections or escalating a single bill", () => {
  const row = { ...line("a", "device", 150), quantity: "1" as never, unitPaise: source(100).paise };
  const { hospital, insurer } = buildDisputeLetters(auditHospitalBill(bill(row), terms, { incompleteImport: true }));
  for (const text of [hospital.plainText, hospital.markdown]) {
    expect(text).toContain("Please verify the reported figures");
    expect(text).not.toMatch(/differs|Expected amount|₹1\.00|correction requested/);
  }
  for (const text of [insurer.plainText, insurer.markdown]) {
    expect(text).toContain("Request for settlement information");
    expect(text).not.toMatch(/revised|Bima Bharosa|Ombudsman|unresolved/i);
  }
  const review = buildDisputeLetters(auditBillVsTpaSettlement(bill(row), sheet(entry(row, 10))));
  expect(review.insurer.markdown).toContain("whether a room-linked deduction applies");
  expect(review.insurer.markdown).not.toContain("excluded charge");
});

it("matches the single-bill golden letters", async () => {
  await expect(JSON.stringify(buildDisputeLetters(hospitalReport(true)), null, 2) + "\n")
    .toMatchFileSnapshot("../../../benchmarks/fixtures/dispute-kit/single-bill.json");
});

it("matches the settlement golden letters", async () => {
  await expect(JSON.stringify(buildDisputeLetters(settlementReport()), null, 2) + "\n")
    .toMatchFileSnapshot("../../../benchmarks/fixtures/dispute-kit/settlement.json");
});
