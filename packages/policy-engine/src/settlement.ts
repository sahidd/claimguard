import { matchCatalogItem } from "@claimguard/irdai-catalog";
import type {
  Balance, Citation, DeductionKind, LineItem, Paise, PolicyCitation,
  SettlementDeduction, SourceAmount, TpaSettlement,
} from "@claimguard/irdai-catalog";
import { Audit, covers, date, evidence } from "./audit.js";
import type { Entry } from "./audit.js";
import { matchEntries } from "./matching.js";
import { balance, money, sum, valid } from "./money.js";
import type { Ratio } from "./policy.js";

function actual(ctx: Audit, fields: TpaSettlement["stated"], entry?: Entry, fallback?: Paise): Balance | undefined {
  const { billed, approved, deducted } = fields;
  const base = billed ? billed.paise : fallback;
  const a = approved?.paise;
  const d = deducted?.paise;
  const invalid = [billed, approved, deducted].find(value => value && !valid(value.paise));
  if (invalid || (valid(base) && ((valid(a) && a > base) || (valid(d) && d > base) ||
      (valid(a) && valid(d) && a + d !== base)))) {
    ctx.add({ rule: "CG-MATH-001", insurer: true, severity: "error", confirmed: true,
      entries: entry ? [entry] : [], reportedAmount: invalid ?? (valid(a) && valid(base) && a > base ? approved : deducted ?? approved),
      evidence: [billed, approved, deducted].flatMap(v => v ? [v.source] : []),
      calculation: (valid(a) ? a : "?") + " approved + " + (valid(d) ? d : "?") + " deducted vs " +
        (valid(base) ? base : "?") + " billed (paise)",
      message: "Reported settlement values are out of range or do not balance." });
    ctx.reasons.add("Inconsistent settlement amounts.");
    return;
  }
  if (valid(base) && (valid(a) || valid(d))) return balance(base, d ?? base - a!);
}

function clauseKey(text: string) {
  return text.toLowerCase().replace(/^(?:policy\s+)?(?:clause|cl\.?|section|sec\.?)\s*[:#-]?\s*/i, "").trim();
}

function cited(ctx: Audit, kind: DeductionKind, lines: LineItem[], value?: string) {
  if (!value?.trim() || !lines.length) return false;
  const { policy } = ctx;
  const prop = policy.proportionate;
  const matches = (c: PolicyCitation) => ctx.verified(c) && clauseKey(c.clause) === clauseKey(value);
  return lines.every(line => {
    if (ctx.options.verifiedClauses?.some(c => c.kind === kind && covers(c.scope, line) && matches(c.source))) return true;
    if (kind === "proportionate" && prop?.enabled && covers(prop.associated, line) && matches(prop.source)) return true;
    if (policy.conditions.status === "confirmed" && policy.conditions.orderedSteps.some(step =>
      step.kind === kind && covers(step.scope, line) && matches(step.source))) return true;
    const cover = ctx.cover.get(line.id);
    if (kind !== "exclusion" || cover?.status !== "excluded") return false;
    const list = /^(?:irdai\s+)?list\s*[-:]?\s*(I|1)\s*[,/:–-]?\s*(?:item|sl\.?\s*no\.?|#)\s*[:#-]?\s*(\d+)$/i.exec(value);
    return matches(cover.source) || (!!list && Number(list[2]) === cover.item.itemNumber);
  });
}

function uncited(ctx: Audit, lines: LineItem[], entry?: Entry, deduction?: SettlementDeduction) {
  const citations: Citation[] = [];
  const proof = ctx.options.verified2024SettlementRule;
  if (ctx.edition.kind !== "unresolved" && ctx.edition.version === "IRDAI-2024-05-29" && evidence(proof) &&
      ctx.inTerm && date(ctx.bill.admission) && ctx.bill.admission! >= "2024-05-29" &&
      (!ctx.settlement?.issued || (date(ctx.settlement.issued) && ctx.settlement.issued >= ctx.bill.admission!))) {
    citations.push({ kind: "irdai-clause", circular: "IRDAI/HLT/CIR/PRO/84/5/2024", version: "2024-05-29",
      clause: "Chapter I paragraph 17(b)", applicability: "confirmed",
      sourceUrl: "https://stableinvestor.com/wp-content/uploads/2024/06/Master-Circular-Health-Insurance-29052024.pdf#page=9" });
  }
  ctx.add({ rule: "CG-TPA-UNCITED-001", insurer: true, lines, entries: entry ? [entry] : [],
    confirmed: !!ctx.options.reviewedSettlement && !deduction?.reportedCitation?.trim(),
    ...(deduction && { deductionId: deduction.id }), reportedAmount: deduction?.amount ?? ctx.settlement?.stated.deducted,
    reportedCitation: deduction?.reportedCitation, citations, evidence: proof ? [proof] : [],
    message: deduction?.reportedCitation?.trim() ? "Verify the reported citation against the applicable terms." :
      "Request the specific policy clause and itemization for this disallowance." });
}

function proportionate(ctx: Audit, entry: Entry, lines: LineItem[], amount: Paise, ratios: Map<string, Ratio>) {
  const facts = lines.map(line => ratios.get(line.id)!);
  const common = { lines, entries: [entry], citations: facts.flatMap(f => f.citations),
    evidence: facts.flatMap(f => f.evidence), calculation: facts.map(f => f.calculation).join(" / "),
    reportedAmount: { raw: String(amount) + " paise", paise: amount, source: entry.source } };
  if (facts.every(f => f.state === "excluded")) {
    const confirmed = facts.every(f => f.confirmed);
    ctx.add({ ...common, rule: "CG-PROP-001", severity: "error", confirmed,
      disputedCharge: { key: JSON.stringify(["proportionate", entry.id]), paise: amount },
      message: "A proportionate cut was reported on an excluded charge. Verify the contractual basis." });
    if (!confirmed) ctx.block("Verify the binding exemption for " + entry.id);
  } else if (facts.every(f => f.state === "tariff")) {
    ctx.add({ ...common, rule: "CG-PROP-002", message: "Request room-linked tariff evidence and the enabling clause." });
    ctx.block("Missing tariff proof for " + entry.id);
  } else if (lines.some(l => (l.category === "room" && ratios.get(l.id)?.expected !== 0) ||
      ctx.lines.get(l.id)!.hospitalDisputablePaise) ||
      facts.some(f => f.state !== "computed" || !valid(f.expected))) {
    ctx.add({ ...common, rule: "match-review", message: "Confirm the proportionate base, allocation and policy terms." });
    ctx.block("Unresolved proportionate base for " + entry.id);
  } else {
    const expected = sum(facts.map(f => f.expected!));
    if (amount !== expected) ctx.add({ ...common, rule: "CG-PROP-003", expectedPaise: expected,
      disputedCharge: { key: JSON.stringify(["proportionate", entry.id]), paise: money(Math.max(0, amount - expected)) },
      severity: "error", confirmed: true, message: "Reported proportionate cut differs from the verified calculation." });
  }
}

type Adjustment = "co-pay" | "sub-limit" | "deductible" | "room-cap";
interface ReportedStep { kind: Adjustment; entry: Entry; lines: LineItem[]; amount: Paise }

// Billing allocations within an entire policy scope may differ by design. Compare
// each connected set of entries and applicable steps once on their common base.
function compareSteps(ctx: Audit, reported: ReportedStep[]) {
  const checked = new Set<ReportedStep>();
  for (const first of reported) {
    if (checked.has(first)) continue;
    const kind = first.kind;
    const ids = new Set(first.lines.map(l => l.id));
    const steps = ctx.steps.filter(s => s.kind === kind);
    const peers = reported.filter(r => r.kind === kind);
    let size: number;
    do {
      size = ids.size;
      for (const step of steps) if (step.lineIds.some(id => ids.has(id))) step.lineIds.forEach(id => ids.add(id));
      for (const peer of peers) if (peer.lines.some(l => ids.has(l.id))) peer.lines.forEach(l => ids.add(l.id));
    } while (ids.size !== size);
    const group = peers.filter(peer => peer.lines.some(l => ids.has(l.id)));
    group.forEach(r => checked.add(r));
    const lines = [...ids].map(id => ctx.items.get(id)!);
    if (lines.some(l => ctx.lines.get(l.id)!.hospitalDisputablePaise)) continue;
    const expected = sum(lines.map(line => ctx.lines.get(line.id)!.adjustments[kind] ?? 0));
    const amount = sum(group.map(r => r.amount));
    const applicable = steps.filter(s => s.lineIds.some(id => ids.has(id)));
    if (amount !== expected) ctx.add({ rule: "CG-MATH-001", severity: "error", confirmed: true, lines,
      disputedCharge: { key: JSON.stringify([kind, ...group.map(r => r.entry.id).sort()]), paise: money(Math.max(0, amount - expected)) },
      entries: group.map(r => r.entry), expectedPaise: expected,
      reportedAmount: { raw: amount + " paise", paise: amount, source: first.entry.source },
      calculation: applicable.map(s => s.calculation).join(" / ") || "No applicable step in the confirmed policy.",
      citations: applicable.flatMap(s => s.citations), evidence: applicable.flatMap(s => s.evidence),
      message: "Reported " + kind + " differs from the expected amount." });
  }
}

function inspect(ctx: Audit, entry: Entry, lines: LineItem[], ratios: Map<string, Ratio>, reported: ReportedStep[]) {
  const kinds = new Map<DeductionKind, Paise>();
  let total = 0n;
  let bad: SourceAmount | undefined;
  for (const deduction of entry.deductions) {
    const amount = deduction.amount.paise;
    if (!valid(amount)) { bad = deduction.amount; continue; }
    if (!amount) continue;
    total += BigInt(amount);
    const unclassified = deduction.kind === "other" || deduction.kind === "unknown";
    const ratioEvidence = /\b(proportionate|proportional|pro[- ]?rata)\b/i.test(deduction.reason ?? "") ||
      cited(ctx, "proportionate", lines, deduction.reportedCitation);
    const kind = unclassified && ratioEvidence ? "proportionate" : deduction.kind;
    if (!cited(ctx, kind, lines, deduction.reportedCitation)) uncited(ctx, lines, entry, deduction);
    if (total <= BigInt(Number.MAX_SAFE_INTEGER)) kinds.set(kind, money((kinds.get(kind) ?? 0) + amount));
  }
  const deducted = bad ?? (entry.deductions.length ? { raw: total + " paise", source: entry.source,
    ...(total <= BigInt(Number.MAX_SAFE_INTEGER) && { paise: money(total) }) } : undefined);
  const observed = actual(ctx, { ...entry, ...(deducted && { deducted }) }, entry,
    lines.length ? sum(lines.map(l => ctx.lines.get(l.id)!.billed)) : undefined);
  if (observed) {
    ctx.observedEntries.push({ ...observed, id: entry.id });
    if (observed.deducted && !deducted) {
      uncited(ctx, lines, entry);
      ctx.block("Request an itemized deduction for " + entry.id);
    }
  } else ctx.reasons.add("Missing or inconsistent settlement lines.");
  if (!lines.length) return;
  for (const [kind, amount] of kinds) {
    if (kind === "proportionate") {
      proportionate(ctx, entry, lines, amount, ratios);
    } else if (kind === "exclusion") {
      const line = lines[0]!;
      const candidate = lines.length === 1 ? matchCatalogItem(line.description,
        ctx.edition.kind === "unresolved" ? undefined : ctx.edition.version) : undefined;
      const cover = ctx.cover.get(line.id);
      if (candidate?.listCitation.list === "I") {
        const repeated = entry.deductions.filter(d => d.kind === "exclusion" && (d.amount.paise ?? 0) > 0).length > 1;
        if (repeated || cover?.status !== "excluded" || amount > ctx.lines.get(line.id)!.billed) {
          ctx.add({ rule: "CG-IRDAI-L1", lines, entries: [entry], confirmed: cover?.status === "covered",
            disputedCharge: { key: JSON.stringify(["exclusion", entry.id]), paise: amount },
            citations: [candidate.listCitation, ...(cover ? [cover.source] : [])],
            message: repeated ? "Verify that repeated List I exclusions do not deduct the same charge twice." :
              cover ? "Check this disallowance against the rider." : "Verify optional cover for this deduction." });
        }
      } else ctx.block("Verify exclusion scope for " + entry.id);
    } else if (kind === "co-pay" || kind === "deductible" || kind === "sub-limit" || kind === "room-cap") {
      if (observed) reported.push({ kind, amount, lines, entry });
    } else ctx.block("Verify other disallowances for " + entry.id);
  }
}

export function auditSettlement(ctx: Audit, settlement: TpaSettlement, ratios: Map<string, Ratio>) {
  const { entries, stated } = settlement;
  const matched = matchEntries(ctx, entries);
  const policyKnown = ctx.expectedKnown;
  const reported: ReportedStep[] = [];
  for (const entry of entries) inspect(ctx, entry, matched.get(entry.id) ?? [], ratios, reported);
  const full = entries.length > 0 && ctx.observedEntries.length === entries.length;
  if (policyKnown && full && ctx.matches.every(m => m.status === "matched")) compareSteps(ctx, reported);
  const combined = full ? balance(sum(ctx.observedEntries.map(row => row.billed)),
    sum(ctx.observedEntries.map(row => row.deducted))) : undefined;
  const declared = actual(ctx, stated, undefined, combined?.billed);
  if (combined) for (const field of ["billed", "approved", "deducted"] as const) {
    const source = stated[field];
    if (source && source.paise !== combined[field]) {
      ctx.add({ rule: "CG-MATH-001", severity: "error", confirmed: true, insurer: true, reportedAmount: source,
        entries, expectedPaise: combined[field], message: "Settlement " + field + " total differs from the entries." });
      ctx.reasons.add("Conflicting settlement totals.");
    }
  }
  if (!entries.length) {
    ctx.reasons.add("Request settlement itemization.");
    if (declared?.deducted || (stated.deducted?.paise ?? 0) > 0) uncited(ctx, []);
  }
  const comparable = !stated.billed || stated.billed.paise === combined?.billed;
  const observed = declared ?? (!stated.approved && !stated.deducted && comparable ? combined : undefined);
  if (!observed || ctx.total !== observed.billed) {
    ctx.reasons.add("No comparable full settlement balance.");
    return;
  }
  return observed;
}
