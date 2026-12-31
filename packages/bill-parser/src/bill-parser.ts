import { findCatalogMatches } from "@claimguard/irdai-catalog";
import type {
  Bill, CatalogEntry, Category, DecimalQuantity, LineItem, Paise, ParseConfidence, SourceAmount,
} from "@claimguard/irdai-catalog";
import { amount, field, ImportLog, key, parseDate } from "./import.js";
import type { ParsedImport, Row, TextInput } from "./import.js";
import { description, isSummary, readRows } from "./layout.js";

export interface ParsedBillLine extends LineItem {
  confidence: ParseConfidence;
  amountPaise: Paise;
  catalogCandidates: readonly CatalogEntry[];
}

export interface ParsedBill extends Bill {
  lines: ParsedBillLine[];
  patientRef?: string;
  claimRef?: string;
  roomCategory?: string;
  roomRatePerDayPaise?: Paise;
  declaredTotalPaise?: Paise;
  summaries: { label: string; amount: SourceAmount }[];
}

const categoryRules: readonly [Category, RegExp][] = [
  ["package", /\b(package|pkg|bundle)\b/],
  ["ambulance", /\bambulance\b/],
  ["implant", /\b(implants?|stents?|prosthesis|prostheses|orthopaedic screws?)\b/],
  ["device", /\b(devices?|pacemaker|defibrillator|infusion pump)\b/],
  ["consumable", /\b(consumables?|syringes?|gloves|cotton|gauze|cannula|diapers?|catheters?|dressings?|bandages?|electrodes?)\b/],
  ["pharmacy", /\b(pharmacy|pharma|medicines?|drugs?|medications?|tablets?|capsules?|inj|meropenem|paracetamol|clopidogrel)\b/],
  ["diagnostics", /\b(diagnostics?|lab|laboratory|pathology|radiology|imaging|investigations?|mri|ct|x ray|xray|ecg|cbc|ultrasound)\b/],
  ["anesthetist", /\b(ana?esthetist|ana?esthesia|ana?esthesiologist)\b/],
  ["surgeon", /\bsurgeons?\b/],
  ["doctor", /\b(doctor|dr|consultation|consultant|physician|rmo|visit)\b/],
  ["nursing", /\b(nurse|nursing)\b/],
  ["ot", /\b(ot|operation theatre|operating theatre)\b/],
  ["procedure", /\b(procedures?|surgeries|surgery|operation)\b/],
  ["icu", /\b(icu|nicu|picu|iccu|intensive care)\b/],
  ["room", /\b(room|bed rent|bed charges|ward|accommodation)\b/],
  ["treatment", /\b(treatment|therapy|chemotherapy|physiotherapy|dialysis)\b/],
  ["other", /\b(admin|administrative|registration|documentation|misc|miscellaneous|other|mrd)\b/],
];

export function classifyCategory(label: string): Category {
  const text = label.toLowerCase().replace(/[^a-z0-9]+/g, " ");
  return categoryRules.find(([, pattern]) => pattern.test(text))?.[0] ?? "unknown";
}

const lineAmounts = ["netamount", "amount", "billed", "billedamount", "billedamt", "billamount", "statedamount", "total"];

function billLine(row: Row, label: string, id: string): ParsedBillLine {
  const { fields, source } = row;
  const stated = amount(row, lineAmounts, true);
  if (stated?.paise === undefined) throw new Error("Missing item amount");
  const group = field(fields, "category", "department", "head");
  const explicit = classifyCategory(group ?? "");
  const inferred = classifyCategory(label);
  const category = explicit !== "unknown" ? explicit :
    inferred !== "unknown" ? inferred : classifyCategory(field(fields, "section") ?? "");
  const credit = /[-−(]/.test(stated.raw.replace(/\/-$/, "")) || fields.kind === "credit";
  const included = fields.kind === "included";
  const pricing = field(fields, "pricing") ?? "unknown";
  const taxTreatment = field(fields, "taxtreatment") ?? "unknown";
  const separateCharge = field(fields, "separatecharge") ?? (included ? "no" : "unknown");
  if (pricing !== "mrp" && pricing !== "fixed" && pricing !== "standard" &&
      pricing !== "room-dependent" && pricing !== "unknown") throw new Error("Invalid pricing");
  if (taxTreatment !== "included" && taxTreatment !== "added" && taxTreatment !== "none" &&
      taxTreatment !== "unknown") throw new Error("Invalid tax treatment");
  if (separateCharge !== "yes" && separateCharge !== "no" && separateCharge !== "unknown") {
    throw new Error("Invalid separate charge flag");
  }
  const line: ParsedBillLine = {
    id, description: label, category, source, confidence: row.confidence,
    kind: credit ? "credit" : included ? "included" : "charge",
    taxTreatment, separateCharge, pricing,
    amountPaise: stated.paise,
    catalogCandidates: findCatalogMatches(label).map(match => match.entry),
    statedAmount: stated,
  };
  const date = field(fields, "date", "servicedate", "billdate");
  if (date) line.serviceDate = parseDate(date);
  const quantity = field(fields, "quantity", "qty", "units");
  if (quantity) {
    if (!/^\d+(?:\.\d+)?$/.test(quantity)) throw new Error("Invalid quantity");
    line.quantity = quantity as DecimalQuantity;
  }
  const unit = field(fields, "unit");
  if (unit) line.unit = unit;
  const code = field(fields, "providercode", "itemcode", "code");
  if (code) line.providerCode = code;
  const creditFor = field(fields, "creditforlineid");
  if (creditFor) line.creditForLineId = creditFor;
  const rate = amount(row, fields.unitpaise != null ? ["unit"] : ["rate", "unitprice", "unitrate"]);
  if (rate?.paise !== undefined) line.unitPaise = rate.paise;
  const tax = amount(row, ["tax", "gst"]);
  if (tax?.paise !== undefined) line.taxPaise = tax.paise;
  const discount = amount(row, ["discount"], true);
  if (discount?.paise !== undefined) line.discountPaise = discount.paise;
  const packageFlag = field(fields, "ispackage", "package", "pkg");
  if (packageFlag) {
    if (/^(?:yes|true|1|y|package)$/i.test(packageFlag)) line.isPackage = true;
    else if (/^(?:no|false|0|n)$/i.test(packageFlag)) line.isPackage = false;
    else line.packageLineId = packageFlag;
  }
  const packageId = field(fields, "packagelineid");
  if (packageId) line.packageLineId = packageId;
  const tariff = field(fields, "tarifflinkedtoroom");
  if (tariff) {
    if (!/^(true|false|yes|no|1|0)$/i.test(tariff)) throw new Error("Invalid tariff flag");
    line.tariffLinkedToRoom = /^(true|yes|1)$/i.test(tariff);
    line.tariffEvidence = { origin: "bill", source };
  }
  return line;
}

const totalPriority: Record<string, number> = {
  gross: 1, grossamount: 1, grosstotal: 1, total: 2, totalbill: 2, totalcharges: 2,
  totalamount: 2, totalbilled: 2, totalbilledamount: 2, grandtotal: 3, net: 4, netamount: 4, nettotal: 4,
  netbill: 4, totalpayable: 4, netpayable: 4, declaredtotal: 4, statedtotal: 4,
};

function parse(input: unknown, textOnly: boolean): ParsedImport<ParsedBill> {
  const log = new ImportLog();
  const bill: ParsedBill = { id: "bill", currency: "INR", schemaVersion: 1, lines: [], summaries: [] };
  let priority = 0;
  let admissionUnresolved = false;
  const ids = new Set<string>();
  function summary(label: string, value: SourceAmount) {
    const name = key(label.replace(/@?\s*\(?\d+(?:\.\d+)?\s*%\)?$/, ""));
    bill.summaries.push({ label, amount: value });
    if (name.endsWith("discount")) bill.invoiceDiscount = value;
    if (["gst", "tax", "taxes", "totaltax"].includes(name)) bill.invoiceTax = value;
    const rank = totalPriority[name];
    if (rank && rank >= priority && value.paise !== undefined) {
      if (rank === priority && value.paise !== bill.declaredTotalPaise) {
        log.issues.push({ message: "Conflicting declared totals", source: value.source });
      }
      priority = rank;
      bill.statedTotal = value;
      bill.declaredTotalPaise = value.paise;
    }
  }

  for (const row of readRows(input, "bill", log, textOnly)) {
    try {
      const f = row.fields;
      const label = description(f);
      if (label && isSummary(label)) {
        const value = amount(row, lineAmounts, /discount/i.test(label));
        if (!value) throw new Error("Missing summary amount");
        summary(label, value);
      } else if (row.metadata) {
        const hospital = field(f, "hospital", "hospitalname");
        if (hospital) bill.hospital = hospital;
        const patient = field(f, "patientref", "patientreference", "patientid", "patientno", "uhid", "ipno", "patient", "patientname");
        if (patient) bill.patientRef = patient;
        const claim = field(f, "claimref", "claimreference", "claimno", "claimid", "claimnumber");
        if (claim) bill.claimRef = claim;
        const invoice = field(f, "invoice", "invoiceref", "invoiceno", "billno");
        if (invoice) bill.invoiceRef = invoice;
        const room = field(f, "roomcategory", "roomtype");
        if (room) bill.roomCategory = room;
        const roomRate = amount(row, ["roomrateperday", "roomrentperday", "roomrateday", "roomrentday", "roomrate", "roomrent"]);
        if (roomRate?.paise !== undefined) bill.roomRatePerDayPaise = roomRate.paise;
        const admission = ["admission", "admissiondate", "dateofadmission", "doa"].some(name => f[name] != null);
        if (admission) {
          try {
            for (const name of ["admission", "admissiondate", "dateofadmission", "doa"]) {
              const raw = field(f, name);
              if (!raw) continue;
              const value = parseDate(raw);
              if (bill.admission && bill.admission !== value) throw new Error("Conflicting admission dates");
              if (!admissionUnresolved) bill.admission = value;
            }
          } catch (error) {
            admissionUnresolved = true;
            delete bill.admission;
            log.issues.push({ message: error instanceof Error ? error.message : "Invalid admission date", source: row.source });
          }
        }
        const discharge = field(f, "discharge", "dischargedate", "dateofdischarge", "dod");
        if (discharge) bill.discharge = parseDate(discharge);
        const issued = field(f, "issued", "billdate");
        if (issued) bill.issued = parseDate(issued);
        for (const name of [...Object.keys(totalPriority), "discount", "gst", "tax", "cgst", "sgst", "invoicediscount", "invoicetax"]) {
          const value = amount(row, [name], name.endsWith("discount"));
          if (value) summary(name === "invoicetax" ? "tax" : name, value);
        }
        if (!hospital && !patient && !claim && !invoice && !room && !roomRate && !admission &&
            !discharge && !issued && !bill.summaries.length && Object.keys(f).length) {
          throw new Error("Unrecognized bill metadata or missing description");
        }
      } else {
        if (!label || !/\p{L}/u.test(label)) throw new Error("Missing item description");
        const id = field(f, "id", "lineid") ?? "line-" + (bill.lines.length + 1);
        if (ids.has(id)) throw new Error("Duplicate bill line ID");
        bill.lines.push(billLine(row, label, id));
        ids.add(id);
        log.rowConfidence.push({ source: row.source, confidence: row.confidence });
        continue;
      }
      log.structuralLines.push(row.source);
    } catch (error) {
      log.reject(row, error instanceof Error ? error.message : "Invalid bill row");
    }
  }
  return log.finish(bill, bill.lines.length > 0 || bill.declaredTotalPaise !== undefined);
}

export function parseHospitalBill(input: unknown): ParsedImport<ParsedBill> {
  return parse(input, false);
}

export function parseHospitalBillText(input: TextInput): ParsedImport<ParsedBill> {
  return parse(input, true);
}
