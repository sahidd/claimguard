import { IRDAI_CATALOG } from "@claimguard/irdai-catalog";
import type { Balance } from "@claimguard/irdai-catalog";
import type { EngineReport } from "./audit.js";
import { sum, valid } from "./money.js";

function requireFact(condition: unknown, label: string): asserts condition {
  if (!condition) throw new Error("Audit invariant failed: " + label);
}

function checkNumbers(value: unknown): void {
  if (typeof value === "number") requireFact(valid(value), "unsafe number");
  else if (value && typeof value === "object") {
    for (const [key, field] of Object.entries(value)) {
      if (/paise$/i.test(key)) requireFact(valid(field), "invalid " + key);
      checkNumbers(field);
    }
  }
}
function checkBalance(b: Balance) {
  requireFact(valid(b.billed) && valid(b.deducted) && valid(b.approved) &&
    b.approved + b.deducted === b.billed, "balance");
}

export function assertAuditInvariants(report: EngineReport): void {
  checkNumbers(report);
  const { reconciliation: rec, waterfall: w } = report;
  for (const row of [...report.lines, ...report.observedEntries, ...w.steps]) checkBalance(row);
  for (const row of report.lines) {
    requireFact(sum(Object.values(row.adjustments)) === row.deducted &&
      row.hospitalDisputablePaise === (row.adjustments.hospital ?? 0), "line adjustments");
  }
  requireFact(sum(w.steps.map(s => s.deducted)) === sum(report.lines.map(row => row.deducted)), "step allocations");
  const total = w.totalBilledPaise;
  const hospital = w.hospitalDisputablePaise;
  const insurer = w.insurerDisputablePaise ?? 0;
  requireFact(w.invoiceOverstatementPaise <= hospital, "invoice corrections");
  requireFact(hospital + insurer <= (total ?? 0), "overlapping disputes");
  if (rec.status !== "complete") requireFact(rec.reasons.length > 0, "missing reconciliation reasons");
  const expected = rec.status !== "unavailable" ? rec.expected : undefined;
  const observed = rec.status !== "unavailable" ? rec.observed : undefined;
  for (const b of [expected, observed]) if (b) {
    checkBalance(b);
    requireFact(b.billed === total, "claim scope");
  }
  requireFact(expected?.approved === w.expectedNetPayablePaise && observed?.approved === w.actualTpaApprovedPaise, "payable");
  if (expected) {
    requireFact(sum(report.lines.map(row => row.hospitalDisputablePaise)) === hospital, "hospital adjustments");
    requireFact(sum(report.lines.map(row => row.billed)) === total &&
      sum(report.lines.map(row => row.approved)) === expected.approved &&
      valid(w.policyValidDeductionsPaise) && hospital + w.policyValidDeductionsPaise === expected.deducted, "expected waterfall");
  }
  if (rec.status === "complete") {
    requireFact(observed && expected && !rec.reasons.length, "incomplete comparison");
    requireFact(sum(report.observedEntries.map(row => row.approved)) === observed.approved &&
      sum(report.observedEntries.map(row => row.billed)) === total, "observed waterfall");
    requireFact(w.insurerDisputablePaise !== undefined && insurer === Math.max(0, expected.approved - observed.approved) &&
      w.potentialRecoveryPaise === insurer && insurer <= observed.deducted, "recovery");
  } else requireFact(w.potentialRecoveryPaise === undefined && w.insurerDisputablePaise === undefined, "unverified recovery");
  for (const finding of report.findings) {
    if (finding.rule.startsWith("CG-IRDAI-L")) {
      const first = finding.citations[0];
      const number = { I: 1, II: 2, III: 3, IV: 4 };
      requireFact(first?.kind === "irdai-list" && finding.rule === "CG-IRDAI-L" + number[first.list], "missing or wrong list");
    }
    for (const c of finding.citations) {
      if (c.kind === "irdai-list") requireFact(IRDAI_CATALOG.some(entry =>
        entry.list === c.list && entry.itemNumber === c.itemNumber && entry.source.circular === c.circular &&
        entry.circularVersion === c.circularVersion && c.annexure === "I" &&
        c.page === entry.source.page && c.sourceUrl === entry.source.url), "unregistered list citation");
      if (c.kind === "irdai-clause") requireFact(c.circular.trim() && c.clause.trim() && c.sourceUrl.trim(), "missing authority");
    }
  }
}
