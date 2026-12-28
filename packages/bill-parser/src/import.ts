import type {
  EvidenceRef, ImportResult, IsoDate, ParseConfidence, SourceAmount,
} from "@claimguard/irdai-catalog";
import { readAmount } from "./money.js";

export type PageText = { page: number; lines: readonly string[] };
export type TextInput = string | readonly string[] | readonly PageText[];
export type Fields = Record<string, unknown>;
export type Row = {
  metadata?: boolean;
  fields: Fields;
  source: EvidenceRef;
  lineNumber: number;
  confidence: ParseConfidence;
};
type Unparsed = ImportResult<unknown>["unparsedLines"][number] & { lineNumber: number };
export type ParsedImport<T> = Omit<ImportResult<T>, "document" | "unparsedLines"> & {
  document: T;
  unparsedLines: readonly Unparsed[];
  structuralLines: readonly EvidenceRef[];
};

export class ImportLog {
  readonly unparsedLines: Unparsed[] = [];
  readonly structuralLines: EvidenceRef[] = [];
  readonly rowConfidence: ImportResult<unknown>["rowConfidence"][number][] = [];
  readonly issues: ImportResult<unknown>["issues"][number][] = [];

  reject(row: Row, reason: string) {
    const { source, lineNumber } = row;
    this.unparsedLines.push({ source, lineNumber, text: source.excerpt ?? "", reason });
    this.rowConfidence.push({ source, confidence: "LOW" });
  }

  finish<T>(document: T, hasValues: boolean): ParsedImport<T> {
    if (!hasValues) this.issues.push({ message: "No usable amounts found. Check the layout or paste text." });
    const low = this.issues.length > 0 || this.rowConfidence.some(row => row.confidence === "LOW");
    const medium = this.rowConfidence.some(row => row.confidence === "MEDIUM");
    return {
      document,
      confidence: low ? "LOW" : medium ? "MEDIUM" : "HIGH",
      rowConfidence: this.rowConfidence,
      unparsedLines: this.unparsedLines,
      structuralLines: this.structuralLines,
      issues: this.issues,
    };
  }
}

export function isObject(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function key(label: string): string {
  return label.toLowerCase().replace(/\s*\((?:inr|rs\.?|₹)\)/gi, "").replace(/[^a-z0-9]/g, "");
}

export function namedFields(input: Fields): Fields {
  const result: Fields = Object.create(null);
  for (const [name, value] of Object.entries(input)) {
    const normalized = key(name);
    if (Object.hasOwn(result, normalized)) throw new Error("Duplicate field");
    result[normalized] = value;
  }
  return result;
}

export function field(fields: Fields, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = fields[name];
    if (value == null || value === "") continue;
    if (!["string", "number", "boolean"].includes(typeof value)) throw new Error("Invalid field " + name);
    const text = String(value).trim();
    if (text) return text;
  }
  return undefined;
}

export function amount(row: Row, names: string[], allowCredit = false): SourceAmount | undefined {
  for (const name of names) {
    for (const column of [name + "paise", name]) {
      const value = row.fields[column];
      if (value == null || value === "" || value === "-") continue;
      return readAmount(value, row.source, column.endsWith("paise"), allowCredit);
    }
  }
  return undefined;
}

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function parseDate(value: string): IsoDate {
  const local = /^(\d{1,2})[/-](\d{1,2}|[a-z]{3})[/-](\d{4})$/i.exec(value);
  let iso = value;
  if (local) {
    const [, day = "", month = "", year] = local;
    const numeric = /^\d+$/.test(month) ? month : String(months.indexOf(month.toLowerCase()) + 1);
    iso = [year, numeric.padStart(2, "0"), day.padStart(2, "0")].join("-");
  }
  const date = new Date(iso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(date.getTime()) ||
      date.getUTCFullYear() < 1 || date.toISOString().slice(0, 10) !== iso) {
    throw new Error("Invalid calendar date");
  }
  return iso as IsoDate;
}

export function makeRow(
  documentId: string, lineNumber: number, text: string, locator = "line " + lineNumber,
): Row {
  return { fields: {}, source: { documentId, locator, excerpt: text }, lineNumber, confidence: "HIGH" };
}
