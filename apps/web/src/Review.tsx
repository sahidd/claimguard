import type { ParsedBill, ParsedImport, ParsedTpaSettlement } from "@claimguard/bill-parser";
import type { Category, SourceAmount } from "@claimguard/irdai-catalog";
import { amount, date, moneyText, reviewSource } from "./policy.js";

export const categories: Category[] = ["room", "icu", "procedure", "treatment", "pharmacy", "implant",
  "device", "consumable", "diagnostics", "package", "ambulance", "doctor", "surgeon", "anesthetist",
  "nursing", "ot", "other", "unknown"];
export const read = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
export const lineAnchor = (side: string, id: string) => side + "-" + encodeURIComponent(JSON.stringify(id));

function editedAmount(raw: string, original: SourceAmount | undefined, label: string): SourceAmount | undefined {
  if (raw === moneyText(original?.paise)) return original;
  const paise = amount(raw, label);
  if (paise !== undefined) return { paise, raw, source: reviewSource(label) };
}

export function reviewedBill(original: ParsedBill, form: FormData) {
  const { admission: _a, discharge: _d, statedTotal: _t, declaredTotalPaise: _p, roomCategory: _r, ...rest } = original;
  const admission = date(read(form, "admission"), "admission date");
  const discharge = date(read(form, "discharge"), "discharge date");
  if (admission && discharge && discharge < admission) throw new Error("Discharge must be on or after admission.");
  const statedTotal = editedAmount(read(form, "bill-total"), original.statedTotal, "bill total");
  const roomCategory = read(form, "room-category");
  const lines = original.lines.map((line, index) => {
    const { tariffEvidence, tariffLinkedToRoom, ...rest } = line;
    const description = read(form, "bill-description-" + index);
    if (!description) throw new Error("Enter a description for bill line " + line.id + ".");
    const raw = read(form, "bill-amount-" + index);
    const statedAmount = editedAmount(raw, line.statedAmount, "bill row " + line.id);
    if (statedAmount?.paise === undefined) throw new Error("Enter an amount for bill line " + line.id + ".");
    const category = read(form, "category-" + index) as Category;
    const separateCharge = read(form, "separate-" + index) as typeof line.separateCharge;
    const tariff = read(form, "tariff-" + index);
    const changed = (tariff === "yes" ? true : tariff === "no" ? false : undefined) !== tariffLinkedToRoom;
    return { ...rest, description, category, separateCharge, statedAmount, amountPaise: statedAmount.paise,
      ...(tariff !== "" && { tariffLinkedToRoom: tariff === "yes",
        tariffEvidence: !changed && tariffEvidence ? tariffEvidence : { origin: "user" as const, source: reviewSource("Tariff for " + line.id) } }) };
  });
  return { ...rest, lines, ...(admission && { admission }), ...(discharge && { discharge }),
    ...(statedTotal && { statedTotal, declaredTotalPaise: statedTotal.paise! }), ...(roomCategory && { roomCategory }) };
}

export function reviewedSettlement(original: ParsedTpaSettlement, form: FormData, bill: ParsedBill) {
  const entries = original.entries.map((entry, index) => {
    const { billed: _b, approved: _a, billLineRefs: _r, ...rest } = entry;
    const billed = editedAmount(read(form, "tpa-billed-" + index), entry.billed, "TPA billed for " + entry.id);
    const approved = editedAmount(read(form, "tpa-approved-" + index), entry.approved, "TPA approved for " + entry.id);
    const billLineRefs = read(form, "match-" + index).split(",").map(id => id.trim()).filter(Boolean);
    if (billLineRefs.some(id => !bill.lines.some(line => line.id === id))) throw new Error("Check the bill line IDs mapped to " + entry.id + ".");
    const description = read(form, "tpa-description-" + index);
    const corrected = read(form, "tpa-deducted-" + index);
    const originalCut = entry.deductions.length === 1 ? entry.deductions[0] : undefined;
    const deduction = editedAmount(corrected, originalCut?.amount, "TPA deduction for " + entry.id);
    const deductions = entry.deductions.length > 1 ? entry.deductions : deduction ? [{
      ...originalCut, id: originalCut?.id ?? "review-" + entry.id, amount: deduction, kind: originalCut?.kind ?? "unknown" as const,
    }] : [];
    return { ...rest, description, deductions, ...(approved && { approved }), ...(billed && { billed }),
      ...(billLineRefs.length && { billLineRefs }) };
  });
  const stated = Object.fromEntries((["billed", "approved", "deducted"] as const).flatMap(key => {
    const value = editedAmount(read(form, "tpa-total-" + key), original.stated[key], "settlement total " + key);
    return value ? [[key, value]] : [];
  }));
  return { ...original, stated, entries };
}

export function ImportIssues({ result }: { result: ParsedImport<ParsedBill | ParsedTpaSettlement> }) {
  return <>
    <p>Import confidence <strong>{result.confidence}</strong>. Review inferred columns and the original text before confirming.</p>
    {result.issues.length > 0 && <ul className="notice">{result.issues.map((issue, index) => <li key={index}>{issue.message} {issue.source?.locator}</li>)}</ul>}
    {result.unparsedLines.length > 0 && <details open><summary>Unparsed fragments ({result.unparsedLines.length})</summary>
      <ul>{result.unparsedLines.map((row, index) => <li key={index}>{row.source.locator} · {row.reason}<pre>{row.text}</pre></li>)}</ul>
    </details>}
    {result.structuralLines.length > 0 && <details><summary>Source headers and totals</summary>
      <ul>{result.structuralLines.map((source, index) => <li key={index}>{source.locator}<pre>{source.excerpt}</pre></li>)}</ul>
    </details>}
  </>;
}

export function BillRows({ bill }: { bill: ParsedBill }) {
  return <div className="rows">{bill.lines.map((line, index) =>
    <details id={lineAnchor("bill", line.id)} key={line.id} className="record">
      <summary>{line.id} · {line.description} · ₹{moneyText(line.amountPaise)} · {line.confidence}</summary>
      <div className="fields">
        <label>Bill description {line.id}<input name={"bill-description-" + index} defaultValue={line.description} /></label>
        <label>Billed INR {line.id}<input name={"bill-amount-" + index} inputMode="decimal" defaultValue={moneyText(line.amountPaise)} /></label>
        <label>Category {line.id}<select name={"category-" + index} defaultValue={line.category}>{categories.map(category => <option key={category}>{category}</option>)}</select></label>
        <label>Separate charge {line.id}<select name={"separate-" + index} defaultValue={line.separateCharge}>{["unknown", "yes", "no"].map(answer => <option key={answer}>{answer}</option>)}</select></label>
        <label>Verified tariff link {line.id}<select name={"tariff-" + index} defaultValue={line.tariffLinkedToRoom === undefined ? "" : line.tariffLinkedToRoom ? "yes" : "no"}>
          <option value="">Unresolved</option><option value="yes">Linked to room category</option><option value="no">Independent of room category</option>
        </select></label>
      </div>
      <p>{line.source.locator}</p><pre>{line.source.excerpt}</pre>
    </details>)}</div>;
}

export function SettlementRows({ settlement }: { settlement: ParsedTpaSettlement }) {
  return <>
    <div className="fields">{(["billed", "approved", "deducted"] as const).map(key => <label key={key}>Settlement total {key} (INR)
      <input name={"tpa-total-" + key} defaultValue={moneyText(settlement.stated[key]?.paise)} inputMode="decimal" /></label>)}</div>
    <div className="rows">{settlement.entries.map((entry, index) =>
      <details id={lineAnchor("tpa", entry.id)} key={entry.id} className="record">
        <summary>{entry.id} · {entry.description} · {entry.confidence}</summary>
        <div className="fields">
          <label>Settlement description {entry.id}<input name={"tpa-description-" + index} defaultValue={entry.description} /></label>
          <label>Billed INR {entry.id}<input name={"tpa-billed-" + index} defaultValue={moneyText(entry.billed?.paise)} inputMode="decimal" /></label>
          <label>Approved INR {entry.id}<input name={"tpa-approved-" + index} defaultValue={moneyText(entry.approved?.paise)} inputMode="decimal" /></label>
          {entry.deductions.length <= 1 && <label>Deducted INR {entry.id}<input name={"tpa-deducted-" + index}
            defaultValue={moneyText(entry.deductions[0]?.amount.paise)} inputMode="decimal" /></label>}
          <label>Confirmed bill line IDs {entry.id} (comma separated)<input name={"match-" + index} defaultValue={entry.billLineRefs?.join(", ")} /></label>
        </div>
        {entry.deductions.length > 0 && <ul>{entry.deductions.map((cut, index) => <li key={index}>{cut.kind} · ₹{moneyText(cut.amount.paise)} · {cut.reason} {cut.reportedCitation}</li>)}</ul>}
        <p>{entry.source.locator}</p><pre>{entry.source.excerpt}</pre>
      </details>)}</div>
  </>;
}
