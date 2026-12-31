import { field, ImportLog, isObject, key, makeRow, namedFields } from "./import.js";
import type { Fields, Row, TextInput } from "./import.js";
import { parseMoneyToPaise } from "./money.js";

type Mode = "bill" | "tpa";
const descriptionColumns = ["description", "particulars", "item", "itemname", "service", "servicename",
  "expensehead", "chargehead", "billhead", "expense", "details", "name", "head"];
const amounts = new Set([
  "amount", "netamount", "billed", "billedamount", "billamount", "claimed", "claimedamount",
  "approved", "approvedamount", "allowed", "admissible", "admissibleamount", "payable",
  "deducted", "deduction", "deductions", "deductedamount", "deductionamount", "disallowed",
  "disallowedamount", "disallowance", "nonpayable", "settledamount", "amountclaimed", "amountapproved",
  "total", "claimedamt", "approvedamt", "deductedamt", "deductionamt", "billedamt", "admitted",
  "admittedamount", "allowedamount", "payableamount", "nonpayableamount", "disallowedamt",
]);

export function description(fields: Fields): string | undefined {
  return field(fields, ...descriptionColumns);
}

function* jsonRows(input: unknown, mode: Mode, log: ImportLog): Generator<Row> {
  const root = makeRow(mode, 1, "", "/");
  try {
    let value = input;
    if (typeof input === "string") {
      const json = input.replace(/^\uFEFF/, "");
      root.source.excerpt = json;
      JSON.parse(json); // Reject malformed syntax before preserving the decimal tokens.
      // JSON.parse alone silently keeps the last duplicate, even for escaped keys.
      const objects: Set<string>[] = [];
      const exact = json.replace(/"(?:[^"\\]|\\.)*"(?:\s*:)?|[{}]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, token => {
        if (token === "{") objects.push(new Set());
        else if (token === "}") objects.pop();
        else if (token.endsWith(":")) {
          const name: string = JSON.parse(token.slice(0, -1));
          const names = objects.at(-1)!;
          if (names.has(name)) throw new Error("Duplicate JSON key");
          names.add(name);
        } else if (!token.startsWith('"')) return JSON.stringify(token);
        return token;
      });
      value = JSON.parse(exact);
    }
    let list = value;
    let pointer = "";
    if (isObject(value)) {
      const { lines, items, entries, lineItems, deductions, ...metadata } = value;
      const collections = Object.entries({ lines, items, entries, lineItems, deductions }).filter(([, v]) => v !== undefined);
      if (collections.length > 1) throw new Error("Ambiguous JSON row arrays");
      const collection = collections[0];
      if (collection && !Array.isArray(collection[1])) throw new Error("Expected a JSON row array");
      list = collection?.[1] ?? [];
      if (collection) pointer = "/" + collection[0];
      root.source.excerpt = JSON.stringify(metadata);
      root.fields = namedFields(metadata);
      root.metadata = Boolean(collection) || !description(root.fields);
      if (isObject(metadata.metadata)) root.fields = { ...namedFields(metadata.metadata), ...root.fields };
      if (root.fields.currency && root.fields.currency !== "INR") throw new Error("Expected INR");
      yield root;
    }
    if (!Array.isArray(list)) throw new Error("Expected a JSON row array");
    for (const [index, item] of list.entries()) {
      const row = makeRow(mode, index + 1, JSON.stringify(item) ?? "", pointer + "/" + index);
      try {
        if (!isObject(item)) throw new Error("Expected a JSON object");
        row.fields = namedFields(item);
        if (mode === "tpa" && pointer === "/deductions") {
          if (row.fields.amount !== undefined) {
            row.fields.deducted = row.fields.amount;
            delete row.fields.amount;
          }
          if (row.fields.amountpaise !== undefined) {
            row.fields.deductedpaise = row.fields.amountpaise;
            delete row.fields.amountpaise;
          }
        }
        yield row;
      } catch (error) {
        log.reject(row, error instanceof Error ? error.message : "Invalid JSON row");
      }
    }
  } catch (error) {
    log.reject(root, error instanceof SyntaxError ? "Malformed JSON" : "Invalid JSON document");
  }
}

// Quoted delimiters, embedded newlines and doubled quotes follow CSV conventions.
function splitRecord(text: string, delimiter: string): string[] | undefined {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '"' && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (char === '"') {
      if (!quoted && (closed || cell.trim())) throw new Error("Unexpected quote in field");
      closed = quoted;
      quoted = !quoted;
    } else if (!quoted && char === delimiter) {
      cells.push(cell.trim());
      cell = "";
      closed = false;
    } else {
      if (closed && char?.trim()) throw new Error("Unexpected text after quote");
      cell += char;
    }
  }
  if (quoted) return undefined;
  cells.push(cell.trim());
  return cells;
}

function physicalRows(input: TextInput, mode: Mode, log: ImportLog): Row[] {
  if (typeof input === "string") {
    return input.replace(/^\uFEFF/, "").split(/\r\n?|\n/).map((text, i) => makeRow(mode, i + 1, text));
  }
  const rows: Row[] = [];
  for (const [index, part] of input.entries()) {
    if (typeof part === "string") rows.push(makeRow(mode, index + 1, part));
    else {
      if (!part.lines.some(line => line.trim())) {
        log.issues.push({ message: "No text on page " + part.page + ". Paste or transcribe this page." });
      }
      for (const [i, text] of part.lines.entries()) {
        rows.push(makeRow(mode, i + 1, text, "page " + part.page + ", line " + (i + 1)));
      }
    }
  }
  return rows;
}

function inferredCells(text: string, mode: Mode): string[] {
  const words = text.replace(/(₹|\bRs\.?|\bINR)\s+(?=[(+-]?\d)/gi, "$1").split(/\s+/);
  const numeric = (value: string) => parseMoneyToPaise(value) !== null;
  if (mode === "tpa") {
    const start = words.findIndex((word, i) => i > 0 && numeric(word));
    if (start < 0) return [text];
    let end = start;
    while (end < words.length && numeric(words[end]!)) end++;
    const result = [words.slice(0, start).join(" "), ...words.slice(start, end)];
    if (end < words.length) result.push(words.slice(end).join(" "));
    return result;
  }

  let start = words.length;
  while (start > 0 && numeric(words[start - 1]!)) start--;
  if (start === words.length) return [text];
  return [words.slice(0, start).join(" "), ...words.slice(start)];
}

function fallback(cells: string[], mode: Mode): string[] {
  if (mode === "bill") {
    if (cells.length === 2) return ["description", "amount"];
    if (cells.length === 4) return ["description", "qty", "rate", "amount"];
  } else {
    if (cells.length === 2) return ["description", "deducted"];
    if (cells.length === 3 && parseMoneyToPaise(cells[2]!) === null) {
      return ["description", "deducted", "reason"];
    }
    if (cells.length === 4 || cells.length === 5) {
      return ["description", "billed", "approved", "deducted", "reason"].slice(0, cells.length);
    }
  }
  throw new Error("Ambiguous column layout");
}

const summaryLabel = /^(?:sub\s*total|section\s*total|page\s*total|gross(?:\s+total|\s+amount)?|grand\s*total|net(?:\s+(?:payable|amount|total|bill))?|total(?:\s+(?:billed|bill|amount|payable|charges|discount|tax|deductions?|approved|deducted))?|discount|[cis]?gst|tax(?:es)?)(?:\s*@?\s*\d+(?:\.\d+)?\s*%)?$/i;
const metadata = /^(hospital(?: name)?|patient(?: name| id| ref(?:erence)?| no\.?)?|uhid|ip no\.?|claim(?: ref(?:erence)?| id| no\.?| number)|bill no\.?|invoice(?: no\.?| ref)|admission(?: date)?|date of admission|doa|discharge(?: date)?|date of discharge|dod|room category|room type|room (?:rent|rate)\s*(?:\/|per)\s*day|room rate|settlement date|bill date|tpa|insurer)(?:\s*[:=|]\s*|\s{2,}|\t)(.+)$/i;
const section = /^(?:room(?: rent)?|icu|pharmacy|medicines|diagnostics|lab(?:oratory)?|consumables|implants|surgery|procedures|nursing|doctor|ot|miscellaneous|administration)(?:\s+charges)?\s*:?$/i;
const marker = /^(?:[-=|_ ]+|page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|(?:final |hospital |itemized )?bill|(?:claim |tpa )?(?:settlement|deduction) (?:sheet|summary)|(?:medi assist|vidal|paramount|fhpl|star health|hdfc ergo)(?:\s+(?:tpa|insurance|settlement sheet))?)$/i;

export function isSummary(label: string): boolean {
  const normalized = label.replace(/[-:()]/g, " ").trim().replace(/\s+/g, " ");
  return summaryLabel.test(normalized) || /\bsub\s*total\b/i.test(normalized) ||
    /^total billed amount$/i.test(normalized);
}

function isHeader(names: string[]): boolean {
  return names.some(name => descriptionColumns.includes(name) || name === "category") &&
    names.some(name => amounts.has(name.replace(/paise$/, "")));
}

function textCells(text: string, mode: Mode, header: string[] | undefined): string[] {
  const spaced = text.split(/\s{2,}/);
  if (spaced.length > 1) return spaced;
  const words = text.replace(/\b(unit price|net amount|expense head|deduction reason|(?:bill|billed|deducted|approved|claimed|deduction|disallowed|admissible) (?:amount|amt))\b/gi,
    name => name.replace(" ", "")).split(/\s+/);
  if (isHeader(words.map(key)) && !/\d/.test(text)) return words;
  const dated = /^(\d{1,2}[/-](?:\d{1,2}|[a-z]{3})[/-]\d{4}|\d{4}-\d{2}-\d{2})\s+(.+)$/i.exec(text);
  if (dated && header?.[0] === "date") return [dated[1]!, ...inferredCells(dated[2]!, mode)];
  return inferredCells(text, mode);
}

export function* readRows(input: unknown, mode: Mode, log: ImportLog, textOnly: boolean): Generator<Row> {
  const layout = Array.isArray(input) && input.every(value =>
    typeof value === "string" || (isObject(value) && Array.isArray(value.lines) &&
      typeof value.page === "number" && value.lines.every(line => typeof line === "string")));
  if (!textOnly && !layout && (typeof input !== "string" || /^\s*(?:\{|\[\s*(?:\{|["\]]|$))/.test(input))) {
    yield* jsonRows(input, mode, log);
    return;
  }
  if (typeof input !== "string" && !layout) throw new TypeError("Expected page text or lines");
  const lines = physicalRows(input as TextInput, mode, log);
  let header: string[] | undefined;
  let csv = false;
  let currentSection = "";
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i]!;
    const raw = row.source.excerpt ?? "";
    const text = raw.trim();
    if (!text) continue;
    try {
      const meta = metadata.exec(text);
      if (meta) {
        row.metadata = true;
        row.fields = { [key(meta[1]!)]: meta[2]!.trim() };
        yield row;
        continue;
      }
      if (marker.test(text) || section.test(text)) {
        if (section.test(text)) currentSection = text.replace(/:$/, "");
        log.structuralLines.push(row.source);
        continue;
      }
      if (/^[^\d|,\t]+\b(?:hospital|hospitals|medical centre|nursing home)$/i.test(text)) {
        row.metadata = true;
        row.fields = { hospital: text };
        yield row;
        continue;
      }
      let cells: string[];
      const delimiter: string = csv && text.includes(",") ? "" : text.includes("|") ? "|" : raw.includes("\t") ? "\t" : "";
      const tryCsv: boolean = !delimiter && (csv || /[a-z"]\s*,\s*["a-z]/i.test(text));
      if (tryCsv || delimiter) {
        let record = delimiter === "|" && text.startsWith("|") ? text.replace(/^\||\|$/g, "") : raw;
        let parsed = splitRecord(record, delimiter || ",");
        if (!parsed && tryCsv) {
          let end = i;
          while (++end < lines.length) {
            const next = lines[end]!.source.excerpt ?? "";
            if (!next.includes('"')) continue;
            record = lines.slice(i, end + 1).map(line => line.source.excerpt).join("\n");
            parsed = splitRecord(record, ",");
            if (parsed) {
              row.source.excerpt = record;
              row.source.locator += "–" + lines[end]!.lineNumber;
              i = end;
              break;
            }
          }
        }
        if (!parsed) throw new Error("Unclosed quoted field");
        cells = parsed;
      } else {
        const normalized = text.replace(/[:=]\s*(?=[(₹+\d-])/, "  ");
        cells = textCells(normalized, mode, header);
        if (!/\s{2,}/.test(normalized)) row.confidence = "MEDIUM";
      }

      const names = cells.map(key);
      if (isHeader(names) && !cells.some(cell => parseMoneyToPaise(cell) !== null)) {
        header = names;
        csv = tryCsv;
        log.structuralLines.push(row.source);
        continue;
      }
      const first = cells.find(cell => cell.trim())?.replace(/[:=]\s*$/, "").trim() ?? "";
      const summary = isSummary(first);
      const simpleTotal = summary && cells.filter(Boolean).length === 2 &&
        (mode === "bill" || !header || header.length !== cells.length);
      if (simpleTotal) {
        row.fields = { description: first, amount: cells.filter(Boolean)[1] };
      } else {
        if (header && cells.length < header.length && mode === "tpa" &&
            header.slice(cells.length).every(name => /reason|clause|remarks/.test(name))) {
          while (cells.length < header.length) cells.push("");
        }
        if (!header) row.confidence = "MEDIUM";
        const columns = header ?? fallback(cells, mode);
        if (columns.length !== cells.length || new Set(columns).size !== columns.length) {
          throw new Error("Missing, extra or duplicate columns");
        }
        row.fields = Object.fromEntries(columns.map((name, index) => [name, cells[index]]));
        if (summary) row.fields.description = first;
      }
      if (currentSection) row.fields.section = currentSection;
      yield row;
    } catch (error) {
      log.reject(row, error instanceof Error ? error.message : "Unrecognized input");
    }
  }
}
