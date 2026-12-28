import type { Citation, EvidenceRef, LineItem, Paise } from "@claimguard/irdai-catalog";
import { Audit, covers, date, evidence, fixed } from "./audit.js";
import { allocate, extension, halfUp, money, sum, valid } from "./money.js";

export interface Ratio {
  state: "excluded" | "tariff" | "unknown" | "computed";
  expected?: Paise;
  calculation: string;
  evidence: EvidenceRef[];
  citations: Citation[];
  confirmed: boolean;
}

function segmentFor(ctx: Audit, line: LineItem) {
  const unit = line.category === "icu" ? "icu" : "room";
  const segments = ctx.policy.stay.filter(s => s.unit === unit && date(s.from) && date(s.through) &&
    s.from <= s.through && s.evidence.some(evidence) && (!line.staySegmentId || s.id === line.staySegmentId) &&
    (!line.serviceDate || (s.from <= line.serviceDate && line.serviceDate <= s.through)));
  return segments.length === 1 ? segments[0] : undefined;
}

function ruleFor(ctx: Audit, line: LineItem, base: Paise): Ratio {
  const { policy, options } = ctx;
  const prop = policy.proportionate;
  const verified = prop && ctx.verified(prop.source);
  const segment = segmentFor(ctx, line);
  const direct = line.category === "room" || line.category === "icu";
  const enabled = verified && prop.enabled && covers(prop.associated, line);
  const citations: Citation[] = verified && !direct ? [prop.source] : [];
  const refs = [...(segment?.evidence ?? []), ...(policy.source ? [policy.source] : [])];
  const result = (state: Ratio["state"], calculation: string, confirmed = false, expected?: Paise): Ratio =>
    ({ state, calculation, confirmed, citations, evidence: refs, ...(expected !== undefined && { expected }) });
  const conflict = options.conflictingTariffIds?.includes(line.id);
  const linked = !conflict && evidence(line.tariffEvidence?.source) ? line.tariffLinkedToRoom : undefined;
  if (line.tariffEvidence) refs.push(line.tariffEvidence.source);
  const historical = ctx.edition.kind !== "unresolved" && ctx.edition.version === "IRDAI-2020-07-22" &&
    date(ctx.bill.admission) && ctx.bill.admission! >= "2020-10-01" && ctx.inTerm && evidence(options.verified2020Norms);
  const clause = ["pharmacy", "implant", "device", "consumable", "diagnostics"].includes(line.category)
    ? "4" : line.category === "icu" ? "7" : linked === false ? "6" : undefined;
  if (historical && clause) {
    citations.push({ kind: "irdai-clause", version: "2020-06-11", circular: "IRDAI/HLT/REG/CIR/151/06/2020",
      clause, applicability: "confirmed",
      sourceUrl: "https://gicpensioners.com/images/circulars/20200914095723-guidelines_-norms-on-proportionate-deductions.pdf#page=1" });
    refs.push(options.verified2020Norms!);
  }
  const excluded = ["pharmacy", "implant", "device", "ambulance", "icu"].includes(line.category) ||
    fixed(line) || (line.category === "consumable" && line.pricing === "mrp") ||
    (line.category === "diagnostics" && line.pricing === "standard" && linked !== true && !conflict) ||
    linked === false || (historical && !!clause);
  if (!direct) {
    if (excluded) return result("excluded", "Excluded from the associated-expense ratio.",
      (historical && !!clause) || (!!verified && (!enabled || linked === false)), money(0));
    if (linked !== true && ["doctor", "surgeon", "anesthetist", "nursing", "ot", "procedure"].includes(line.category)) {
      return result("tariff", "Verify differential billing and the room-category tariff.");
    }
    if (verified && !enabled) return result("computed", "The verified clause does not enable this deduction.", true, money(0));
  }
  if (!ctx.inTerm || !segment) return result("unknown", "Confirm the applicable stay segment.");
  if (segment.limit?.kind === "uncapped") return result("computed", "Documented uncapped stay.", true, money(0));
  const policyCap = line.category === "icu" ? policy.icuCapPerDayPaise : policy.roomRentCapPerDayPaise;
  const cap = segment.resolvedCapPerDayPaise ?? (segment.limit?.kind === "amount" ? segment.limit.dailyPaise :
    segment.limit?.kind === "category" ? segment.limit.confirmedEligibleDailyPaise :
    segment.limit?.kind === "percent" ? undefined : policyCap);
  const rate = segment.actualRoomRatePerDayPaise;
  if (!valid(cap) || !valid(rate) || !rate) return result("unknown", "Confirm the daily cap and rate.");
  if (rate <= cap) return result("computed", "Daily rate " + rate + " is within cap " + cap + ".", true, money(0));
  if (direct) {
    const days = line.quantity ?? (line.statedAmount?.paise === rate ? "1" : undefined);
    if (!days || !/^\d+(?:\.\d+)?$/.test(days) || days.length > 100 || extension(days, rate) !== base) {
      return result("unknown", "Confirm the number of days and direct room base.");
    }
    return result("computed", segment.id + ": " + base + " − half-up(" + days + " × " + cap + ")", true,
      money(base - extension(days, cap)));
  }
  if (!enabled || linked !== true || !valid(policy.roomRentCapPerDayPaise)) {
    return result("unknown", "Verify the associated expense clause, room cap and tariff.");
  }
  const payable = halfUp(BigInt(base) * BigInt(cap), BigInt(rate));
  return result("computed", segment.id + ": " + base + " − half-up(" + base + " × " + cap + " / " + rate + ")",
    true, money(base - payable));
}

export function applyPolicy(ctx: Audit) {
  const ratios = new Map<string, Ratio>();
  const { policy } = ctx;
  for (const row of ctx.lines.values()) {
    const line = ctx.items.get(row.id)!;
    const cover = ctx.cover.get(row.id);
    if (cover?.status === "excluded") ctx.apply([row], {
      kind: "exclusion", calculation: "Verified optional item exclusion.", citations: [cover.source],
      evidence: [cover.source.source],
    }, new Map([[row.id, row.approved]]));
    const ratio = ruleFor(ctx, line, row.approved);
    const direct = line.category === "room" || line.category === "icu";
    ratios.set(row.id, line.category === "icu" ? { ...ratio, state: "excluded", expected: money(0),
      calculation: "ICU has a separate direct cap.", confirmed: ratio.citations.some(c => c.kind === "irdai-clause") } : ratio);
    const associated = policy.proportionate?.enabled && covers(policy.proportionate.associated, line);
    if (!row.approved) continue;
    if (ratio.expected === undefined) {
      if (direct || associated) ctx.block(row.id + ": " + ratio.calculation);
      continue;
    }
    if (ratio.expected) ctx.apply([row], {
      kind: direct ? "room-cap" : "proportionate", calculation: ratio.calculation,
      evidence: ratio.evidence, citations: ratio.citations,
    }, new Map([[row.id, ratio.expected]]));
  }
  if (policy.conditions.status !== "confirmed") ctx.block("Confirm policy steps and their order.");
  else for (const step of policy.conditions.orderedSteps) {
    if (!ctx.verified(step.source)) {
      ctx.block("Verify the clause for " + step.id);
      break;
    }
    const rows = [...ctx.lines.values()].filter(row => covers(step.scope, ctx.items.get(row.id)!));
    const base = sum(rows.map(row => row.approved));
    let cut: Paise;
    let calculation: string;
    if (step.kind === "co-pay") {
      if (!valid(step.rate) || step.rate > 10000) throw new RangeError("Invalid co-pay basis points");
      cut = halfUp(BigInt(base) * BigInt(step.rate), 10000n);
      calculation = "half-up(" + base + " × " + step.rate + " / 10000)";
    } else {
      const remaining = money(step.remaining);
      if (step.kind !== "deductible" && step.kind !== "sub-limit") throw new TypeError("Unknown policy step");
      cut = money(step.kind === "deductible" ? Math.min(remaining, base) : Math.max(0, base - remaining));
      calculation = step.kind === "deductible" ? "min(" + remaining + ", " + base + ")" : "max(0, " + base + " − " + remaining + ")";
    }
    if (ctx.expectedKnown) ctx.apply(rows, { kind: step.kind, calculation, evidence: [step.source.source],
      citations: [step.source] }, allocate(cut, rows));
  }
  return ratios;
}
