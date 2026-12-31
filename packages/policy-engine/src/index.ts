import type { Bill, PolicyTerms, TpaSettlement } from "@claimguard/irdai-catalog";
import { Audit, emptyPolicy } from "./audit.js";
import type { AuditOptions, EngineReport } from "./audit.js";
import { auditBilling } from "./billing.js";
import { assertAuditInvariants } from "./invariants.js";
import { balance, money, sum } from "./money.js";
import { applyPolicy } from "./policy.js";
import { auditSettlement } from "./settlement.js";

export { assertAuditInvariants };
export type { AuditOptions, EngineReport, Finding, Step, Waterfall, AuditLine } from "./audit.js";
export type { AuditReport, DisputeLetters, LetterDraft, Paise, PolicyTerms, Bill, TpaSettlement } from "@claimguard/irdai-catalog";

function run(ctx: Audit): EngineReport {
  auditBilling(ctx);
  const ratios = applyPolicy(ctx);
  const observed = ctx.settlement ? auditSettlement(ctx, ctx.settlement, ratios) : undefined;
  if (!ctx.settlement) ctx.reasons.add("Single bill. No settlement supplied.");
  const lines = [...ctx.lines.values()];
  const total = ctx.total;
  const supported = sum(lines.map(row => row.hospitalDisputablePaise));
  const hospital = money(ctx.invoiceOverstatement + (supported <= (total ?? 0) - ctx.invoiceOverstatement ? supported : 0));
  const expected = ctx.expectedKnown && total !== undefined
    ? balance(total, sum(lines.map(row => row.deducted))) : undefined;
  const reasons = [...ctx.reasons];
  const complete = expected && observed && !reasons.length;
  const { version, productUin, from, through, source, endorsements } = ctx.policy;
  const report: EngineReport = {
    schemaVersion: 1, mode: ctx.settlement ? "settlement" : "bill",
    billId: ctx.bill.id, ...(ctx.settlement && { settlementId: ctx.settlement.id }),
    policy: { version, ...(productUin && { productUin }), ...(from && { from }), ...(through && { through }),
      ...(source && { source }), ...(endorsements && { endorsements }) },
    edition: ctx.edition,
    catalogVersion: ctx.edition.kind === "unresolved" ? ctx.edition.kind : ctx.edition.version,
    rulesVersion: "1.0.0",
    lines, findings: ctx.findings, matches: ctx.matches, observedEntries: ctx.observedEntries,
    reconciliation: !expected && !observed ? { status: "unavailable", reasons } : {
      status: complete ? "complete" : "partial", reasons, ...(expected && { expected }), ...(observed && { observed }),
    },
    waterfall: {
      steps: ctx.steps, ...(total !== undefined && { totalBilledPaise: total }),
      invoiceOverstatementPaise: ctx.invoiceOverstatement, hospitalDisputablePaise: hospital,
      ...(expected && { expectedNetPayablePaise: expected.approved, policyValidDeductionsPaise: money(expected.deducted - hospital) }),
      ...(observed && { actualTpaApprovedPaise: observed.approved }),
      ...(complete && { insurerDisputablePaise: money(Math.max(0, expected.approved - observed.approved)),
        potentialRecoveryPaise: money(Math.max(0, expected.approved - observed.approved)) }),
    },
  };
  assertAuditInvariants(report);
  return report;
}

export function auditHospitalBill(bill: Bill, policy: PolicyTerms = emptyPolicy, options: AuditOptions = {}) {
  return run(new Audit(bill, policy, options));
}

export function auditBillVsTpaSettlement(bill: Bill, settlement: TpaSettlement,
  policy: PolicyTerms = emptyPolicy, options: AuditOptions = {}) {
  return run(new Audit(bill, policy, options, settlement));
}
