import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { expect, it } from "vitest";
import { parseHospitalBill, parseHospitalBillText, parseTpaSettlement } from "@claimguard/bill-parser";
import type { AuditOptions, Finding, PolicyTerms } from "@claimguard/policy-engine";
import { assertAuditInvariants, auditBillVsTpaSettlement } from "@claimguard/policy-engine";
import { buildDisputeLetters } from "@claimguard/dispute-kit";

const root = fileURLToPath(new URL("../fixtures/cases/", import.meta.url));
const cases = readdirSync(root).sort().map(name => {
  const dir = join(root, name);
  const read = (file: string) => readFileSync(join(dir, file), "utf8");
  function input(prefix: string) {
    const files = readdirSync(dir).filter(f => f.startsWith(prefix + "."));
    expect(files, name).toHaveLength(1);
    return { file: files[0]!, raw: read(files[0]!) };
  }
  const policy: { terms: PolicyTerms; options: AuditOptions } = JSON.parse(read("policy.json"));
  const expected = JSON.parse(read("expected.json"));
  return { name, bill: input("bill"), settlement: input("settlement"), policy, expected };
});

function reasons(messages: readonly string[]) {
  const categories = messages.map(message => {
    if (/tariff/i.test(message)) return "tariff";
    if (/allocation of invoice/i.test(message)) return "header allocation";
    if (/invoice totals/i.test(message)) return "invoice totals";
    if (/comparable full settlement/i.test(message)) return "settlement base";
    if (/incomplete or low-confidence/i.test(message)) return "import";
    return message;
  });
  return [...new Set(categories)].sort();
}

function cite(c: Finding["citations"][number]) {
  if (c.kind === "policy-clause") return c.clause;
  const { kind, sourceUrl, ...authority } = c;
  return authority;
}

function finding(f: Finding) {
  const { rule, recipient, status, severity, exportable, evidenceStatus } = f;
  return {
    rule, recipient, status, severity, exportable, evidenceStatus,
    lines: [...f.billLineIds].sort(), citations: f.citations.map(cite),
    reportedPaise: f.reportedAmount?.paise, reportedCitation: f.reportedCitation,
    expectedPaise: f.expectedPaise, disputedPaise: f.disputedCharge?.paise,
  };
}

type Case = typeof cases[number];
type FindingKey = Pick<ReturnType<typeof finding>, "rule" | "lines" | "reportedPaise">;

function ordered(findings: FindingKey[]) {
  const key = (f: FindingKey) => JSON.stringify([f.rule, f.lines, f.reportedPaise]);
  return [...findings].sort((a, b) => key(a).localeCompare(key(b)));
}

function check({ name, bill, settlement, policy, expected }: Case) {
  const pages = bill.file.endsWith(".pages.json");
  const b = pages ? parseHospitalBillText(JSON.parse(bill.raw)) : parseHospitalBill(bill.raw);
  const s = parseTpaSettlement(settlement.raw);
  expect([...b.issues, ...s.issues], name).toEqual([]);
  expect(s.unparsedLines, name).toEqual([]);
  expect(b.unparsedLines.map(row => row.text), name).toEqual(expected.fragments);
  if (pages) {
    expect(b.document.lines.map(row => Number(/^page (\d+)/.exec(row.source.locator)?.[1]))).toEqual(expected.pages);
  }
  if (expected.summaries) expect(b.document.summaries.map(row => row.amount.paise)).toEqual(expected.summaries);
  const report = auditBillVsTpaSettlement(b.document, s.document, policy.terms, {
    ...policy.options, incompleteImport: b.unparsedLines.length > 0,
  });
  assertAuditInvariants(report);
  expect(report.catalogVersion, name).toBe(expected.edition);
  expect(report.edition.kind, name).toBe(expected.selection);
  if (expected.selection === "legacy-override") expect(report.edition).toEqual(policy.terms.edition);
  expect(report.matches.map(m => m.status), name).toEqual(s.document.entries.map(() => "matched"));
  expect(report.observedEntries.map(row => row.id).sort(), name).toEqual(s.document.entries.map(e => e.id).sort());
  for (const entry of s.document.entries) {
    const observed = report.observedEntries.find(row => row.id === entry.id);
    expect(observed, name).toMatchObject({ billed: entry.billedPaise, approved: entry.approvedPaise });
  }
  const { steps, ...totals } = report.waterfall;
  const rec = report.reconciliation;
  const drafts = buildDisputeLetters(report);
  for (const [draft, recipient, cap] of [
    [drafts.hospital, "HOSPITAL", totals.hospitalDisputablePaise],
    [drafts.insurer, "INSURER_GRO", totals.insurerDisputablePaise],
  ] as const) {
    expect(draft.recipient).toBe(recipient);
    const routed = report.findings.filter(f => f.exportable && f.recipient === recipient);
    expect(draft.findingIds).toEqual(routed.map(f => f.id));
    expect(draft.requestedPaise ?? 0).toBeLessThanOrEqual(cap ?? 0);
    for (const f of routed) expect(draft.plainText).toContain(f.rule);
  }
  expect(drafts.insurer.plainText).toContain("Bima Bharosa");
  expect({
    lines: Object.fromEntries(report.lines.map(({ id, billed, approved, deducted }) => [id, { billed, approved, deducted }])),
    findings: ordered(report.findings.map(finding)),
    reconciliation: {
      status: rec.status, reasons: reasons(rec.reasons),
      expected: rec.status === "unavailable" ? null : rec.expected ?? null,
      observed: rec.status === "unavailable" ? null : rec.observed ?? null,
    },
    waterfall: { policyValidDeductionsPaise: null, expectedNetPayablePaise: null, actualTpaApprovedPaise: null,
      insurerDisputablePaise: null, potentialRecoveryPaise: null, ...totals },
    orderedSteps: steps.filter(s => ["deductible", "sub-limit", "co-pay"].includes(s.kind))
      .map(({ kind, billed, approved, deducted }) => ({ kind, billed, approved, deducted })),
    requestedPaise: { hospital: drafts.hospital.requestedPaise ?? null, insurer: drafts.insurer.requestedPaise ?? null },
  }, name).toEqual({
    lines: expected.lines, findings: ordered(expected.findings), reconciliation: expected.reconciliation,
    waterfall: expected.waterfall, orderedSteps: expected.orderedSteps, requestedPaise: expected.requestedPaise,
  });
}

it("keeps one reviewed pair for each case from 01 to 20", () => {
  expect(cases.map(c => Number(c.name.slice(0, 2)))).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
});

it.each(cases)("$name", check);

type Input = Case["bill"];

// Preserve identifiers, money tokens, evidence, and the order of policy steps.
// Only permute records with stable IDs. OCR line numbers and page order are meaningful.
function perturb(input: Input, permutation: number[], upper: boolean, spaces: number): Input {
  const gap = " ".repeat(spaces);
  const blanks = "\n".repeat(spaces + 1);
  if (input.file.endsWith(".pages.json")) {
    const pages: { lines: string[] }[] = JSON.parse(input.raw);
    for (const page of pages) page.lines = page.lines.flatMap(line => ["", gap + line]);
    return { ...input, raw: JSON.stringify(pages) };
  }
  if (!input.file.endsWith(".json")) {
    return { ...input, raw: input.raw.trim().split(/\r?\n/).join(blanks) };
  }
  const document = JSON.parse(input.raw);
  const key = input.file === "bill.json" ? "lines" : "entries";
  const rows: { description: string }[] = document[key];
  const order = permutation.filter(i => i < rows.length);
  expect(order).toHaveLength(rows.length);
  document[key] = order.map(i => {
    const row = rows[i]!;
    const label = upper ? row.description.toUpperCase() : row.description.toLowerCase();
    return { ...row, description: gap + label.replace(/ /g, gap) + gap };
  });
  return { ...input, raw: blanks + JSON.stringify(document, null, spaces) + blanks };
}

it("preserves the golden outcomes under row permutations, label case, whitespace and blank lines", () => {
  const longest = Math.max(...cases.flatMap(({ bill, settlement }) => [
    bill.file === "bill.json" ? JSON.parse(bill.raw).lines.length : 0,
    settlement.file === "settlement.json" ? JSON.parse(settlement.raw).entries.length : 0,
  ]));
  const order = fc.shuffledSubarray(Array.from({ length: longest }, (_, i) => i), { minLength: longest });
  fc.assert(fc.property(order, order, fc.boolean(), fc.integer({ min: 1, max: 4 }),
    (billOrder, sheetOrder, upper, spaces) => {
      for (const fixture of cases) {
        check({ ...fixture, bill: perturb(fixture.bill, billOrder, upper, spaces),
          settlement: perturb(fixture.settlement, sheetOrder, !upper, spaces) });
      }
    }), { seed: 51001, numRuns: 50 });
}, 30000);
