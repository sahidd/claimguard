import { findCatalogMatches, normalizeItemDescription } from "@claimguard/irdai-catalog";
import type { Category, LineItem, ListCitation, Paise } from "@claimguard/irdai-catalog";
import { Audit, date, evidence, fixed } from "./audit.js";
import { balance, extension, money, sum, valid } from "./money.js";

function compatible(a: LineItem, b: LineItem) {
  return !(a.encounterRef && b.encounterRef && a.encounterRef !== b.encounterRef);
}

function duplicate(ctx: Audit, a: LineItem, b: LineItem) {
  if (!compatible(a, b) || a.category !== b.category || a.serviceDate !== b.serviceDate ||
      a.statedAmount?.paise !== b.statedAmount?.paise || a.unit !== b.unit ||
      (a.quantity ?? "").replace(/\.0+$/, "") !== (b.quantity ?? "").replace(/\.0+$/, "") ||
      (a.providerCode && b.providerCode && a.providerCode !== b.providerCode)) return;
  const clean = normalizeItemDescription;
  const near = (s: string) => clean(s).replace(/\b(fees?|charges?|disposable|pieces?)\b/g, "").replace(/\s+/g, " ").trim();
  const fees = ["doctor", "surgeon", "anesthetist", "consumable", "nursing"].includes(a.category);
  if (!fees && !a.serviceDate && !(a.encounterRef && a.encounterRef === b.encounterRef)) return;
  if (clean(a.description) !== clean(b.description) && !(fees && near(a.description) && near(a.description) === near(b.description))) return;
  const review = ctx.options.duplicateReviews?.find(r => evidence(r.source) &&
    ((r.originalId === a.id && r.repeatId === b.id) || (r.originalId === b.id && r.repeatId === a.id)));
  if (review?.sameService === false) return;
  if (review?.repeatId === a.id) [a, b] = [b, a];
  if (a.source.documentId === b.source.documentId && a.source.locator === b.source.locator) {
    ctx.block("Repeated source row. Review the import.");
    ctx.add({ rule: "match-review", lines: [a, b], message: "The same source row was imported twice.", severity: "info" });
    return;
  }
  const confirmed = !!review && ctx.reviewed;
  ctx.add({ rule: "CG-DUP-001", lines: [a, b], severity: confirmed ? "error" : "warning", confirmed,
    disputedCharge: { key: "line:" + b.id, paise: ctx.lines.get(b.id)!.billed },
    evidence: review ? [review.source] : [], reportedAmount: b.statedAmount,
    message: confirmed ? "The same service was billed twice." : "Check for separate administrations or shifts." });
  return confirmed ? b.id : undefined;
}

const contexts: Record<"II" | "III" | "IV", Category[]> = {
  II: ["room", "icu"], III: ["procedure", "ot", "surgeon"], IV: ["treatment", "diagnostics"],
};

function catalog(ctx: Audit, line: LineItem, active: LineItem[]): ListCitation | undefined {
  const matches = findCatalogMatches(line.description, ctx.edition.kind === "unresolved" ? undefined : ctx.edition.version);
  const relatedTo = (list: keyof typeof contexts) => active.find(other => other !== line && compatible(other, line) &&
    contexts[list].includes(other.category) && (list !== "III" || !other.serviceDate ||
      !line.serviceDate || other.serviceDate === line.serviceDate));
  const citations = matches.map(({ listCitation }): ListCitation => ctx.edition.kind === "unresolved"
    ? { ...listCitation, applicability: "unknown" } : listCitation);
  const match = matches[0];
  const citation = citations[0];
  if (!match || !citation) return;
  if (matches.length > 1) {
    if (line.separateCharge === "yes" && citations.some(c => c.list === "I" || relatedTo(c.list))) {
      ctx.add({ rule: "match-review", severity: "info", lines: [line], citations,
        message: "Multiple catalog items match this charge. Confirm the item or split the merged description." });
    }
    return;
  }
  const { list } = citation;
  if (list === "I") {
    const covers = ctx.policy.optionalCover?.filter(c => c.item.itemNumber === citation.itemNumber &&
      c.item.list === "I" && c.item.circular === citation.circular && c.item.circularVersion === citation.circularVersion &&
      c.item.annexure === "I" && ctx.verified(c.source)) ?? [];
    const cover = covers.length === 1 ? covers[0] : undefined;
    if (cover) ctx.cover.set(line.id, cover);
    ctx.add({ rule: "CG-IRDAI-L1", lines: [line], insurer: true, severity: "info",
      citations: [citation, ...(cover ? [cover.source] : [])],
      message: "List I optional item. Coverage depends on the policy and riders." });
    if (!cover) ctx.block("Verify optional coverage for " + line.id);
  } else if (line.separateCharge === "yes") {
    const related = relatedTo(list);
    if (related) ctx.add({ rule: list === "II" ? "CG-IRDAI-L2" : list === "III" ? "CG-IRDAI-L3" : "CG-IRDAI-L4",
      lines: [line, related], citations: [citation], reportedAmount: line.statedAmount,
      message: "Explain separate billing of " + match.entry.officialName + " in the related " + match.entry.subsumedInto + " charges." });
    else ctx.add({ rule: "match-review", severity: "info", lines: [line], citations: [citation],
      message: "Confirm the related billing context for this catalog candidate." });
  } else if (line.separateCharge === "unknown") {
    ctx.add({ rule: "match-review", severity: "info", lines: [line], citations: [citation],
      message: "Confirm that this catalog item was charged separately." });
  }
  return citation;
}

function packages(ctx: Audit, line: LineItem, active: LineItem[], citation?: ListCitation) {
  if (line.separateCharge !== "yes" || fixed(line)) return false;
  const listed = citation && citation.list !== "I";
  if (!listed && !["surgeon", "ot", "room"].includes(line.category)) return false;
  for (const parent of active.filter(fixed)) {
    if (!compatible(parent, line) || (line.packageLineId && line.packageLineId !== parent.id)) continue;
    const exception = line.packageException;
    if (exception?.packageLineId === parent.id && evidence(exception.source) &&
        ["excluded-complication", "non-package-add-on"].includes(exception.kind)) continue;
    const period = parent.packagePeriod;
    if (line.packageLineId !== parent.id) {
      if (!period || !date(period.from) || !date(period.through) || period.through < period.from ||
          !evidence(period.source) || !line.encounterRef || line.encounterRef !== parent.encounterRef ||
          !date(line.serviceDate)) {
        ctx.add({ rule: "match-review", packageReview: true, lines: [line, parent],
          message: "Confirm the package period and encounter before assessing overlap." });
        continue;
      }
      if (line.serviceDate! < period.from || line.serviceDate! > period.through) continue;
    }
    const inclusion = ctx.options.packageInclusions?.find(x => x.lineId === line.id && x.packageId === parent.id && evidence(x.source));
    ctx.add({ rule: "CG-PKG-001", lines: [line, parent], packageReview: true,
      disputedCharge: { key: "line:" + line.id, paise: ctx.lines.get(line.id)!.billed },
      confirmed: !!inclusion, reportedAmount: line.statedAmount, citations: listed ? [citation] : [],
      evidence: [...(period ? [period.source] : []), ...(inclusion ? [inclusion.source] : [])],
      message: inclusion ? "The package schedule includes this separate charge." : "Request the package schedule and itemization." });
    if (inclusion) return true;
  }
  return false;
}

function checkExtension(ctx: Audit, line: LineItem, stated: Paise, credit: number) {
  if (line.taxTreatment === "added" && line.taxPaise === undefined) {
    ctx.block("Confirm the added tax for " + line.id);
    ctx.add({ rule: "CG-MATH-001", lines: [line], reportedAmount: line.statedAmount,
      message: "Please confirm the tax added to this line and its calculation." });
    return 0;
  }
  if (line.quantity === undefined) return 0;
  if (!/^\d+(?:\.\d+)?$/.test(line.quantity) || !/[1-9]/.test(line.quantity) || line.quantity.length > 100) {
    ctx.add({ rule: "invalid-quantity", lines: [line], message: "Check the quantity for this positive charge." });
    ctx.block("Invalid charge quantity.");
    return 0;
  }
  if (line.unitPaise === undefined) return 0;
  if (line.taxPaise && (line.taxTreatment === "unknown" || line.taxTreatment === "none")) {
    ctx.block("Confirm the tax basis for " + line.id);
    return 0;
  }
  const extended = extension(line.quantity, money(line.unitPaise));
  const tax = line.taxTreatment === "added" ? money(line.taxPaise ?? 0) : 0;
  const discount = money(line.discountPaise ?? 0);
  const expected = sum([extended, tax]) - discount;
  if (expected === stated) return 0;
  ctx.add({ rule: "CG-MATH-001", severity: "error", confirmed: true, lines: [line],
    disputedCharge: { key: "line:" + line.id, paise: money(valid(expected) ? Math.max(0, stated - expected - credit) : 0) },
    reportedAmount: line.statedAmount, expectedPaise: valid(expected) ? expected : undefined,
    calculation: "half-up(" + line.quantity + " × " + line.unitPaise + ") + " + tax + " − " + discount + " = " + expected,
    message: "Line extension differs from the stated amount." });
  if (expected < 0 || expected > stated) ctx.block("Resolve line price discrepancies.");
  return valid(expected) ? Math.max(0, stated - expected) : 0;
}

export function auditBilling(ctx: Audit) {
  const { bill } = ctx;
  if ((bill.admission && !date(bill.admission)) || (bill.discharge && !date(bill.discharge)) ||
      (bill.admission && bill.discharge && bill.discharge < bill.admission)) {
    ctx.add({ rule: "invalid-date", message: "Check admission and discharge dates." });
    ctx.block("Confirm admission dates.");
  }
  let known = bill.lines.length > 0;
  const credits = new Map<string, number>();
  let creditTotal = 0;
  for (const line of bill.lines) {
    if (line.serviceDate && (!date(line.serviceDate) || (bill.admission && line.serviceDate < bill.admission) ||
        (bill.discharge && line.serviceDate > bill.discharge))) {
      ctx.add({ rule: "invalid-date", lines: [line], message: "Check this date and any pre- or post-admission care." });
    }
    if (line.kind === "included") continue;
    const amount = line.statedAmount?.paise;
    if (!valid(amount)) {
      known = false;
      ctx.add({ rule: "CG-MATH-001", lines: [line], severity: "error", reportedAmount: line.statedAmount,
        message: "Missing or invalid charge amount. Confirm the source." });
    } else if (line.kind === "credit") {
      creditTotal = sum([creditTotal, amount]);
      if (line.creditForLineId) credits.set(line.creditForLineId, sum([credits.get(line.creditForLineId) ?? 0, amount]));
      else ctx.block("Allocate the invoice credit to its charge.");
    } else if (line.kind === "charge") {
      ctx.lines.set(line.id, { id: line.id, ...balance(amount, 0), hospitalDisputablePaise: money(0), adjustments: {} });
    } else throw new TypeError("Unknown bill line kind");
  }
  const gross = sum([...ctx.lines.values()].map(row => row.billed));
  for (const [id, credit] of credits) {
    const row = ctx.lines.get(id);
    if (!row || row.billed < credit) {
      ctx.block("Resolve credits exceeding or missing their original charge.");
      ctx.add({ rule: "CG-MATH-001", severity: "error", lines: bill.lines.filter(l => l.creditForLineId === id || l.id === id),
        message: "Credit has no sufficient matching charge." });
    } else Object.assign(row, balance(row.billed - credit, 0));
  }
  const tax = bill.invoiceTax?.paise;
  const discount = bill.invoiceDiscount?.paise;
  if ((bill.invoiceTax && !valid(tax)) || (bill.invoiceDiscount && !valid(discount))) known = false;
  if (tax || discount) ctx.block("Confirm allocation of invoice tax or discount before policy calculations.");
  if ((tax && bill.lines.some(l => l.taxPaise)) || (discount && bill.lines.some(l => l.discountPaise))) known = false;
  const computed = sum([gross, valid(tax) ? tax : 0]) - sum([creditTotal, valid(discount) ? discount : 0]);
  const stated = bill.statedTotal?.paise;
  if (valid(stated)) ctx.total = stated;
  else if (known && valid(computed)) ctx.total = computed;
  if (!known) ctx.block("Incomplete or overlapping invoice amounts.");
  if ((bill.statedTotal && !valid(stated)) || (known && (computed < 0 || (valid(stated) && stated !== computed)))) {
    if (ctx.reviewed && known && valid(computed) && valid(stated) && stated > computed) {
      ctx.invoiceOverstatement = money(stated - computed);
    }
    ctx.add({ rule: "CG-MATH-001", severity: "error", confirmed: known, reportedAmount: bill.statedTotal,
      disputedCharge: { key: "invoice", paise: ctx.invoiceOverstatement },
      expectedPaise: known && valid(computed) ? computed : undefined,
      evidence: [bill.invoiceTax, bill.invoiceDiscount].flatMap(v => v ? [v.source] : []),
      lines: bill.lines, calculation: gross + " − " + creditTotal + " + " + (tax ?? 0) + " − " + (discount ?? 0) + " = " + computed,
      message: "Invoice total does not reconcile with the charges, credits, tax and discount." });
    ctx.block("Resolve invoice totals before comparing coverage.");
  }

  const active = bill.lines.filter(l => (ctx.lines.get(l.id)?.billed ?? 0) > 0);
  const previous = new Map<string, LineItem[]>();
  const repeats = new Set<string>();
  const corrections = new Map<string, number>();
  for (const line of active) {
    const row = ctx.lines.get(line.id)!;
    const correction = checkExtension(ctx, line, line.statedAmount!.paise!, credits.get(line.id) ?? 0);
    const key = JSON.stringify([line.category, line.serviceDate, line.unit, line.statedAmount?.paise]);
    const group = previous.get(key) ?? [];
    for (const other of group) {
      const repeatId = duplicate(ctx, other, line);
      if (repeatId) repeats.add(repeatId);
    }
    const citation = catalog(ctx, line, active);
    const included = packages(ctx, line, active, citation);
    corrections.set(line.id, included ? row.billed : Math.max(0, correction - (credits.get(line.id) ?? 0)));
    group.push(line);
    previous.set(key, group);
  }
  // A later row can identify an earlier row as the repeat. Apply one correction per charge.
  for (const line of active) {
    const row = ctx.lines.get(line.id)!;
    const remove = repeats.has(line.id) ? row.billed : corrections.get(line.id)!;
    if (remove && ctx.reviewed) ctx.apply([row], { kind: "hospital", calculation: "Remove the supported overcharge once.",
      evidence: [line.source], citations: [] }, new Map([[row.id, money(remove)]]));
  }
}
