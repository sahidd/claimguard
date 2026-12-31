import { parseHospitalBill, parseHospitalBillText, parseTpaSettlement } from "@claimguard/bill-parser";
import { buildDisputeLetters } from "@claimguard/dispute-kit";
import { assertAuditInvariants, auditBillVsTpaSettlement, auditHospitalBill } from "@claimguard/policy-engine";
import type { CircularVersion, Citation as DomainCitation } from "@claimguard/irdai-catalog";
import { validateCandidate } from "./contract.js";
import type { Balance, Candidate, Citation, Finding } from "./contract.js";
import { readExpected, readInputs, readPolicy } from "./inputs.js";
import type { Fixture } from "./inputs.js";

type Split = Omit<Balance, "payable">;
type RegulatoryCitation = Exclude<DomainCitation, { kind: "policy-clause" }>;
type GoldCitation = Omit<Extract<RegulatoryCitation, { kind: "irdai-list" }>, "kind" | "sourceUrl">
  | Omit<Extract<RegulatoryCitation, { kind: "irdai-clause" }>, "kind" | "sourceUrl"> | string;
type Gold = {
  edition: CircularVersion;
  lines: Record<string, Split>;
  findings: (Omit<Finding, "lineIds" | "citations" | "inLetter" | "disputedPaise"> & {
    lines: string[]; citations: GoldCitation[]; exportable: boolean; disputedPaise?: number;
  })[];
  reconciliation: { status: Candidate["reconciliation"]["status"]; expected: Split | null; observed: Split | null };
  requestedPaise: { hospital: number | null; insurer: number | null };
};

function balance(split: Split): Balance {
  const { billed, approved, deducted } = split;
  return { billed, approved, deducted, payable: approved };
}

function regulatory(citation: Exclude<GoldCitation, string>): Citation {
  if ("list" in citation) {
    const { circular, circularVersion, annexure, list, itemNumber, applicability } = citation;
    return { kind: "irdai-list", circular, edition: circularVersion, annexure, list, itemNumber, applicability };
  }
  const { circular, version, clause, applicability } = citation;
  return { kind: "irdai-clause", circular, edition: version, clause, applicability };
}

export function goldCandidate(fixture: Fixture): Candidate {
  const gold = readExpected(fixture) as Gold;
  const { terms } = readPolicy(readInputs(fixture).policy);
  const { status, expected, observed } = gold.reconciliation;
  return validateCandidate({
    edition: gold.edition,
    findings: gold.findings.map(f => ({
      rule: f.rule, lineIds: f.lines, recipient: f.recipient, status: f.status, inLetter: f.exportable,
      disputedPaise: f.disputedPaise ?? null,
      citations: f.citations.map(c => typeof c === "string"
        ? { kind: "policy-clause", edition: terms.version, clause: c } : regulatory(c)),
    })),
    lines: Object.entries(gold.lines).map(([id, split]) => ({ id, ...balance(split) })),
    reconciliation: { status, expected: expected && balance(expected), observed: observed && balance(observed) },
    requestedPaise: { HOSPITAL: gold.requestedPaise.hospital, INSURER_GRO: gold.requestedPaise.insurer },
    dataEgress: false,
  });
}

export function engineCandidate(fixture: Fixture): Candidate {
  const inputs = readInputs(fixture);
  const { terms, options } = readPolicy(inputs.policy);
  const bill = fixture.bill.endsWith(".pages.json")
    ? parseHospitalBillText(JSON.parse(inputs.bill)) : parseHospitalBill(inputs.bill);
  const auditOptions = { ...options, incompleteImport: bill.unparsedLines.length > 0 };
  const report = inputs.settlement === undefined ? auditHospitalBill(bill.document, terms, auditOptions)
    : auditBillVsTpaSettlement(bill.document, parseTpaSettlement(inputs.settlement).document, terms, auditOptions);
  assertAuditInvariants(report);
  const letters = buildDisputeLetters(report);
  const routedIds = new Set([...letters.hospital.findingIds, ...letters.insurer.findingIds]);
  const rec = report.reconciliation;
  return validateCandidate({
    edition: report.edition.kind === "unresolved" ? null : report.edition.version,
    findings: report.findings.map(f => ({
      rule: f.rule, lineIds: [...f.billLineIds], recipient: f.recipient, status: f.status,
      inLetter: routedIds.has(f.id), disputedPaise: f.disputedCharge?.paise ?? null,
      citations: f.citations.map(c => c.kind === "policy-clause"
        ? { kind: c.kind, clause: c.clause, edition: c.version } : regulatory(c)),
    })),
    lines: report.lines.map(row => ({ id: row.id, ...balance(row) })),
    reconciliation: {
      status: rec.status,
      expected: rec.status !== "unavailable" && rec.expected ? balance(rec.expected) : null,
      observed: rec.status !== "unavailable" && rec.observed ? balance(rec.observed) : null,
    },
    requestedPaise: { HOSPITAL: letters.hospital.requestedPaise ?? null, INSURER_GRO: letters.insurer.requestedPaise ?? null },
    dataEgress: false,
  });
}
