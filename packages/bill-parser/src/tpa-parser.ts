import type {
  DeductionKind, Paise, ParseConfidence, SettlementDeduction, SourceAmount, TpaSettlement,
} from "@claimguard/irdai-catalog";
import { amount, field, ImportLog, isObject, key, namedFields, parseDate } from "./import.js";
import type { ParsedImport, Row, TextInput } from "./import.js";
import { description, isSummary, readRows } from "./layout.js";

const kinds = {
  PROPORTIONATE_ROOM_RENT: "proportionate",
  NON_PAYABLE_ITEM: "exclusion",
  CO_PAY: "co-pay",
  SUB_LIMIT: "sub-limit",
  DEDUCTIBLE: "deductible",
  UNCITED_OR_OTHER: "other",
} as const satisfies Record<string, DeductionKind>;

export type DeductionCategory = keyof typeof kinds;

type SettlementEntry = TpaSettlement["entries"][number];
export interface ParsedSettlementEntry extends SettlementEntry {
  description: string;
  billedPaise?: Paise;
  approvedPaise?: Paise;
  deductedPaise?: Paise;
  deductionReason?: string;
  citedClause?: string;
  deductionCategory: DeductionCategory;
  confidence: ParseConfidence;
}

export interface ParsedTpaSettlement extends TpaSettlement {
  entries: ParsedSettlementEntry[];
}

function category(reason: string): DeductionCategory {
  if (/\b(proportion(?:ate|al)?|pro[\s-]?rata|room[\s-]?rent (?:ratio|proportion))\b/i.test(reason)) return "PROPORTIONATE_ROOM_RENT";
  if (/\bco[\s-]?pay(?:ment)?\b/i.test(reason)) return "CO_PAY";
  if (/\bsub[\s-]?limit\b/i.test(reason)) return "SUB_LIMIT";
  if (/\bdeductible\b/i.test(reason)) return "DEDUCTIBLE";
  if (/\b(non[\s-]?(?:payable|medical|admissible)|inadmissible|excluded|exclusion|irdai list)\b/i.test(reason)) return "NON_PAYABLE_ITEM";
  return "UNCITED_OR_OTHER";
}

function citedClause(reason: string): string | undefined {
  return reason.match(/\b(?:policy\s+)?(?:clause|cl\.?|section|sec\.?)\s*(?:no\.?\s*)?[:#-]?\s*(?:[a-z][.-])?\d+(?:\.[a-z\d]+)*(?:\([a-z\d]+\))*|\b(?:irdai\s+)?list\s*[-:]?\s*(?:IV|III|II|I|[1-4])\b(?:\s*[,/:–-]?\s*(?:item|sl\.?\s*no\.?|#)\s*[:#-]?\s*\d+)?/i)?.[0];
}

const billedNames = ["billed", "billedamt", "billedamount", "billamount", "claimed", "claimedamount", "claimedamt", "amountclaimed"];
const approvedNames = ["approved", "approvedamt", "approvedamount", "amountapproved", "allowed", "allowedamount",
  "admissible", "admissibleamount", "admitted", "admittedamount", "payable", "payableamount", "settledamount"];
const deductedNames = ["deducted", "deduction", "deductedamt", "deductionamt", "deductedamount", "deductionamount",
  "disallowed", "disallowedamt", "disallowedamount", "disallowance", "nonpayable", "nonpayableamount"];

function readDeduction(row: Row, id: string, label: string, nested = false) {
  const value = amount(row, nested ? ["amount", ...deductedNames] : [...deductedNames, "deductions"]);
  const reason = field(row.fields, "deductionreason", "reason", "remarks", "reasonfordeduction", "disallowancereason", "deductionremarks");
  const reported = field(row.fields, "citedclause", "clause", "policyclause", "reportedcitation", "citation");
  const clause = reported && !/^(?:[-–—]+|n\/?a|nil|none|unknown|not (?:cited|provided|applicable))$/i.test(reported)
    ? reported : citedClause(reason ?? "");
  const kind = field(row.fields, "kind", "deductionkind");
  const mapped = (Object.keys(kinds) as DeductionCategory[]).find(key => kinds[key] === kind);
  if (kind && !mapped && kind !== "room-cap" && kind !== "unknown") throw new Error("Invalid deduction kind");
  const inferred = mapped ?? category(reason ?? label);
  const deduction: SettlementDeduction | undefined = value && {
    id,
    amount: value,
    kind: kind === "room-cap" || kind === "unknown" ? kind : kinds[inferred],
    ...(reason && { reason }),
    ...(clause && { reportedCitation: clause }),
  };
  return { deduction, inferred, reason, clause };
}

function entryFor(row: Row, label: string, id: string): ParsedSettlementEntry {
  const billed = amount(row, [...billedNames, "amount"]);
  const approved = amount(row, approvedNames);
  const nested = row.fields.deductions;
  const details = Array.isArray(nested)
    ? nested.map((item, index) => {
        if (!isObject(item)) throw new Error("Expected a deduction object");
        const detail = readDeduction({ ...row, fields: namedFields(item) }, id + "-" + (index + 1), label, true);
        if (!detail.deduction) throw new Error("Missing nested deduction amount");
        return detail;
      })
    : [readDeduction(row, id + "-1", label)];

  const deductions = details.flatMap(detail => detail.deduction ? [detail.deduction] : []);
  if (!billed && !approved && !deductions.length) throw new Error("Missing settlement amounts");
  const detail = details.length === 1 ? details[0] : undefined;
  const deductedPaise = detail?.deduction?.amount.paise;
  const result: ParsedSettlementEntry = {
    id, description: label, source: row.source, confidence: row.confidence,
    deductionCategory: detail?.inferred ?? "UNCITED_OR_OTHER",
    deductions,
    ...(billed && { billed }),
    ...(approved && { approved }),
  };
  if (billed?.paise !== undefined) result.billedPaise = billed.paise;
  if (approved?.paise !== undefined) result.approvedPaise = approved.paise;
  if (deductedPaise !== undefined) result.deductedPaise = deductedPaise;
  if (detail?.reason) result.deductionReason = detail.reason;
  if (detail?.clause) result.citedClause = detail.clause;
  const date = field(row.fields, "servicedate", "date");
  if (date) result.serviceDate = parseDate(date);
  const refs = row.fields.billlinerefs;
  if (Array.isArray(refs) && refs.every(ref => typeof ref === "string")) result.billLineRefs = refs;
  return result;
}

function parse(input: unknown, textOnly: boolean): ParsedImport<ParsedTpaSettlement> {
  const log = new ImportLog();
  const ids = new Set<string>();
  const settlement: ParsedTpaSettlement = {
    id: "tpa", schemaVersion: 1, currency: "INR", entries: [], stated: {},
  };
  function recordTotal(name: keyof TpaSettlement["stated"], value: SourceAmount) {
    const previous = settlement.stated[name];
    if (previous && previous.paise !== value.paise) {
      log.issues.push({ message: "Conflicting settlement totals for " + name, source: value.source });
    }
    settlement.stated[name] = value;
  }
  for (const row of readRows(input, "tpa", log, textOnly)) {
    try {
      const fields = row.fields;
      const label = description(fields) ?? field(fields, "category", "department");
      if (row.metadata || (label && isSummary(label))) {
        const name = key(label ?? "");
        if (!/(sub|section|page)total/.test(name)) {
          const ref = field(fields, "claimref", "reference", "claimreference", "claimid", "claimno", "claimnumber");
          if (ref) settlement.reference = ref;
          const date = field(fields, "settlementdate", "issued");
          if (date) settlement.issued = parseDate(date);
          const totals = isObject(fields.stated) ? { ...row, fields: namedFields(fields.stated) } : row;
          const single = amount(totals, ["amount"]);
          const billed = amount(totals, ["totalbilled", ...billedNames]);
          const approved = amount(totals, ["totalapproved", ...approvedNames]);
          const deducted = amount(totals, ["totaldeducted", "totaldeduction", ...deductedNames]);
          if (single) {
            if (name === "totalbilled" || name === "totalbilledamount") recordTotal("billed", single);
            else if (/^totaldeduct/.test(name)) recordTotal("deducted", single);
            else if (["netpayable", "totalapproved", "totalpayable"].includes(name)) recordTotal("approved", single);
            else log.issues.push({ message: "Confirm the scope of this settlement total", source: row.source });
          }
          if (billed) recordTotal("billed", billed);
          if (approved) recordTotal("approved", approved);
          if (deducted) recordTotal("deducted", deducted);
        }
        log.structuralLines.push(row.source);
        continue;
      }
      if (!label || !/\p{L}/u.test(label)) throw new Error("Missing settlement head");
      const id = field(fields, "id", "entryid") ?? "entry-" + (settlement.entries.length + 1);
      if (ids.has(id)) throw new Error("Duplicate settlement entry ID");
      settlement.entries.push(entryFor(row, label, id));
      ids.add(id);
      log.rowConfidence.push({ source: row.source, confidence: row.confidence });
    } catch (error) {
      log.reject(row, error instanceof Error ? error.message : "Invalid settlement row");
    }
  }
  return log.finish(settlement, settlement.entries.length > 0 || Object.keys(settlement.stated).length > 0);
}

export function parseTpaSettlement(input: unknown): ParsedImport<ParsedTpaSettlement> {
  return parse(input, false);
}

export function parseTpaSettlementText(input: TextInput): ParsedImport<ParsedTpaSettlement> {
  return parse(input, true);
}
