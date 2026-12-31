import type { DisputeLetters, EngineReport, Finding, Paise } from "@claimguard/policy-engine";
import { formatInr, inline, markdown, plainText } from "./render.js";
import type { Block } from "./render.js";

export type { DisputeLetters, LetterDraft } from "@claimguard/policy-engine";

type Draft = DisputeLetters["hospital"];
type Citation = Finding["citations"][number];

export interface DisputeOptions {
  patientName?: string;
  policyNumber?: string;
  claimNumber?: string;
  hospitalName?: string;
  uhidOrIpNumber?: string;
  admissionDate?: string;
  dischargeDate?: string;
  insurerName?: string;
  tpaName?: string;
  letterDate?: string;
  selectedFindingIds?: readonly string[];
}

function citationText(citation: Citation, report: EngineReport): string {
  if (citation.kind === "policy-clause") {
    return "Policy version " + inline(citation.version) + ", clause " + inline(citation.clause);
  }
  const url = /^https:\/\/(?:taxguru\.in|stableinvestor\.com|gicpensioners\.com)\/[A-Za-z0-9/_.%#=-]+$/.test(citation.sourceUrl)
    ? citation.sourceUrl : inline(citation.sourceUrl);
  const reference = citation.kind === "irdai-list"
    ? "Annexure " + citation.annexure + ", List " + citation.list + ", Item " + citation.itemNumber + ", page " + citation.page
    : inline(citation.clause);
  const version = citation.kind === "irdai-list" ? citation.circularVersion : citation.version;
  const historical = citation.applicability === "historical" || (citation.kind === "irdai-list" &&
    report.edition.kind !== "unresolved" && version !== report.edition.version);
  const label = historical ? "Historical reference" :
    citation.applicability === "confirmed" ? "Applicable citation" : "Reference pending applicability review";
  return label + " — " + inline(citation.circular) + ", " + inline(version) + ", " + reference + " — " + url;
}

const reviewRequests: Partial<Record<Finding["rule"], string>> = {
  "CG-MATH-001": "Please verify the reported figures and explain the calculation.",
  "CG-PROP-001": "Please explain whether a room-linked deduction applies to this charge.",
  "CG-PROP-003": "Please verify the room rate, cap and deduction base.",
  "CG-PKG-001": "Please confirm whether the package includes this charge.",
};

function documents(finding: Finding): string {
  if (finding.evidenceStatus === "NEEDS_TARIFF_PROOF") {
    return "Please provide the hospital tariff card for the room category, the differential billing schedule and the enabling policy clause.";
  }
  if (finding.rule === "CG-PKG-001" || finding.evidenceStatus === "NEEDS_PACKAGE_SCHEDULE") {
    return "Please provide the signed package schedule, the inclusion and exclusion lists and the itemised bill.";
  }
  if (finding.rule === "CG-DUP-001") return "Please provide the dated administration or service records and the itemised bill.";
  if (finding.recipient === "HOSPITAL") return "Please provide the itemised bill, including the relevant room, procedure or treatment tariff and any tax or discount calculation.";
  if (finding.rule === "CG-IRDAI-L1") return "Please provide the itemised pharmacy or consumables bill, the applicable policy schedule or rider and the TPA deduction breakup with clause references.";
  return "Please provide the TPA deduction breakup with policy clause references, calculation bases, rates and the itemised pharmacy bill where relevant.";
}

function allocateRequest(findings: Finding[], cap: Paise | undefined): Map<string, Paise> {
  const strongest = new Map<string, Finding>();
  for (const finding of findings) {
    const charge = finding.disputedCharge;
    if (finding.status !== "confirmed" || !charge || !Number.isSafeInteger(charge.paise) || charge.paise <= 0) continue;
    if ((strongest.get(charge.key)?.disputedCharge?.paise ?? 0) < charge.paise) strongest.set(charge.key, finding);
  }
  const supported = new Set(strongest.values());
  const amounts = new Map<string, Paise>();
  let remaining = cap ?? 0;
  for (const finding of findings) {
    if (!supported.has(finding) || remaining <= 0) continue;
    const amount = Math.min(finding.disputedCharge!.paise, remaining) as Paise;
    amounts.set(finding.id, amount);
    remaining -= amount;
  }
  return amounts;
}

function draft(report: EngineReport, options: DisputeOptions, recipient: Draft["recipient"], findings: Finding[]): Draft {
  const hospital = recipient === "HOSPITAL";
  const field = (value: string | undefined, placeholder: string) => (value && inline(value)) || "[" + placeholder + "]";
  const informationOnly = !hospital && report.mode === "bill";
  const subject = hospital ? "Request for itemised hospital bill review" :
    informationOnly ? "Request for settlement information" : "Grievance regarding health insurance claim settlement";
  const allocations = allocateRequest(findings, hospital ? report.waterfall.hospitalDisputablePaise :
    report.reconciliation.status === "complete" ? report.waterfall.insurerDisputablePaise : undefined);
  const requested = [...allocations.values()].reduce<number>((sum, value) => sum + value, 0);
  const patient = field(options.patientName, "Patient name");
  const hospitalName = field(options.hospitalName, "Hospital name");
  const blocks: Block[] = [];
  const paragraph = (text: string) => blocks.push({ kind: "paragraph", text });
  const heading = (text: string) => blocks.push({ kind: "heading", text });
  const item = (text: string) => blocks.push({ kind: "item", text });
  heading(subject);
  paragraph(field(options.letterDate, "Letter date"));
  paragraph(hospital ? "To the Hospital Billing Desk at " + hospitalName :
    "To the Grievance Redressal Officer at " + field(options.insurerName, "Insurer name"));
  paragraph("Dear Sir or Madam,");
  item("Patient — " + patient + " | UHID or IP number — " + field(options.uhidOrIpNumber, "UHID or IP number"));
  item("Policy — " + field(options.policyNumber, "Policy number") + " | Claim — " + field(options.claimNumber, "Claim number"));
  item("Hospital — " + hospitalName + " | TPA — " + field(options.tpaName, "TPA name"));
  item("Admission — " + field(options.admissionDate, "Admission date") + " | Discharge — " + field(options.dischargeDate, "Discharge date"));
  item("Audit edition — " + (report.edition.kind === "unresolved" ? "Pending confirmation" : inline(report.edition.version)));

  if (!findings.length) {
    paragraph("No disputable items were found for this recipient in the selected audit findings.");
  }
  for (const status of ["confirmed", "review"] as const) {
    const section = findings.filter(finding => finding.status === status);
    if (!section.length) continue;
    heading(status === "confirmed" ? "Confirmed findings" : "Clarification and documents requested");
    for (const finding of section) {
      const message = status === "review" ? reviewRequests[finding.rule] ?? finding.message : finding.message;
      item(inline(finding.id) + " (" + inline(finding.rule) + ") — " + inline(message));
      if (finding.billItems?.length) for (const line of finding.billItems) {
        item("Bill line " + inline(line.id) + " — " + inline(line.description) +
          (line.billedPaise !== undefined ? " | Billed " + formatInr(line.billedPaise) : ""));
      } else if (finding.billLineIds.length) item("Bill lines — " + finding.billLineIds.map(inline).join(", "));
      if (finding.settlementEntryIds.length) item("Settlement entries — " + finding.settlementEntryIds.map(inline).join(", "));
      if (finding.reportedAmount?.paise !== undefined) item("Reported amount — " + formatInr(finding.reportedAmount.paise));
      if (status === "confirmed" && finding.expectedPaise !== undefined) item("Expected amount — " + formatInr(finding.expectedPaise));
      const amount = allocations.get(finding.id);
      if (amount !== undefined) item("Disputed amount included in this request — " + formatInr(amount));
      for (const citation of finding.citations) item(citationText(citation, report));
      if (finding.reportedCitation) item("Citation reported by the TPA — " + inline(finding.reportedCitation));
      if (status === "review") item(documents(finding));
    }
  }
  if (requested) paragraph("Total correction requested for the selected confirmed findings — " + formatInr(requested) + ".");
  paragraph(informationOnly ? "Please provide the itemised settlement and the applicable policy terms when available." :
    hospital ? "Please respond in writing and issue a revised bill if a correction is due." :
    "Please respond in writing with the applicable policy terms and issue a revised settlement if a correction is due.");
  if (!hospital && !informationOnly) {
    paragraph("If the grievance remains unresolved, I may raise it through Bima Bharosa (https://bimabharosa.irdai.gov.in) or approach the Insurance Ombudsman where eligible.");
  }
  paragraph("Sincerely, " + patient);
  paragraph("ClaimGuard generated this draft locally from user-supplied documents. Please check it before sending.");
  return {
    recipient, subject, findingIds: findings.map(finding => finding.id),
    ...(requested > 0 && { requestedPaise: requested as Paise }), markdown: markdown(blocks), plainText: plainText(blocks),
  };
}

export function buildDisputeLetters(report: EngineReport, options: DisputeOptions = {}): DisputeLetters {
  const selected = options.selectedFindingIds && new Set(options.selectedFindingIds);
  const findings = report.findings.filter(finding => finding.exportable && (!selected || selected.has(finding.id)));
  return {
    hospital: draft(report, options, "HOSPITAL", findings.filter(finding => finding.recipient === "HOSPITAL")),
    insurer: draft(report, options, "INSURER_GRO", findings.filter(finding => finding.recipient === "INSURER_GRO")),
  };
}
