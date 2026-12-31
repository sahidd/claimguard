import { IRDAI_CATALOG } from "@claimguard/irdai-catalog";
import { validateCandidate } from "./contract.js";
import type { Balance, Candidate, Citation, Finding } from "./contract.js";

type Count = { correct: number; total: number };
const count = (): Count => ({ correct: 0, total: 0 });
const recipients = ["HOSPITAL", "INSURER_GRO"] as const;
const sides = ["expected", "observed"] as const;
const amounts = ["billed", "approved", "deducted", "payable"] as const;
const listForRule = new Map(["I", "II", "III", "IV"].map((list, index) => ["CG-IRDAI-L" + (index + 1), list]));
const clauseRegistry = new Map([
  ["IRDAI/HLT/REG/CIR/151/06/2020", { edition: "2020-06-11", clauses: ["3", "4", "5", "6", "7", "8"] }],
  ["IRDAI/HLT/CIR/PRO/84/5/2024", { edition: "2024-05-29", clauses: ["Chapter I paragraph 17(b)"] }],
]);

const issue = (f: Finding) => JSON.stringify([f.rule, [...f.lineIds].sort()]);
const citationKey = (c: Citation) => JSON.stringify(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)));
const policyKey = (c: { edition: string; clause: string }) => JSON.stringify([c.edition, c.clause]);
const money = (value: number) => Number.isSafeInteger(value) && value >= 0;
const validBalance = (b: Balance) => amounts.every(field => money(b[field])) &&
  b.approved + b.deducted === b.billed && b.approved === b.payable;

export function policyAuthorities(policy: unknown): Set<string> {
  const clauses = new Set<string>();
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    const fields = value as Record<string, unknown>;
    if (fields.kind === "policy-clause" && typeof fields.version === "string" && typeof fields.clause === "string") {
      clauses.add(policyKey({ edition: fields.version, clause: fields.clause }));
    }
    for (const field of Object.values(fields)) visit(field);
  }
  visit(policy);
  return clauses;
}

function registered(c: Citation, policy: ReadonlySet<string>) {
  if (c.kind === "policy-clause") return policy.has(policyKey(c));
  if (c.kind === "irdai-list") return IRDAI_CATALOG.some(e => e.list === c.list && e.itemNumber === c.itemNumber &&
    e.circularVersion === c.edition && e.source.circular === c.circular && e.source.annexure === c.annexure);
  const source = clauseRegistry.get(c.circular);
  return source?.edition === c.edition && source.clauses.includes(c.clause);
}

function gates(candidate: Candidate, gold: Candidate, policy: ReadonlySet<string>) {
  const failures = new Set<string>();
  const fail = (category: string, detail: string) => failures.add(category + ": " + detail);
  if (candidate.dataEgress) fail("data egress", "candidate declared external access or egress");
  const { reconciliation: rec } = candidate;
  const rowBases = new Map(candidate.lines.map(row => [row.id, row.billed]));
  const referenceBases = new Map(gold.lines.map(row => [row.id, row.billed]));
  const rowTotal = candidate.lines.reduce((total, row) => total + row.billed, 0);
  const referenceTotal = gold.lines.reduce((total, row) => total + row.billed, 0);
  const claimBase = rec.expected?.billed ?? rec.observed?.billed ?? rowTotal;
  const referenceClaimBase = gold.reconciliation.expected?.billed ?? gold.reconciliation.observed?.billed ?? referenceTotal;
  if (!money(rowTotal) || rowBases.size !== candidate.lines.length) fail("financial", "duplicate row balances or unsafe row sum");
  for (const row of candidate.lines) if (!validBalance(row)) fail("financial", "invalid row balance " + row.id);
  if ((rec.status === "complete" && (!rec.expected || !rec.observed)) ||
      (rec.status === "unavailable" && (rec.expected || rec.observed))) {
    fail("financial", "claim balances inconsistent with reconciliation status");
  }
  for (const side of sides) {
    const b = rec[side];
    if (b && (!validBalance(b) || b.billed !== claimBase)) fail("financial", "invalid claim balance or scope " + side);
  }
  if (rec.expected && (rowTotal !== claimBase ||
      candidate.lines.reduce((total, row) => total + row.approved, 0) !== rec.expected.approved)) {
    fail("financial", "row balances do not sum to the expected claim");
  }
  const supportByScope = { HOSPITAL: new Map<string, number>(), INSURER_GRO: new Map<string, number>() };
  const seen = new Set<string>();
  const goldFindings = new Map(gold.findings.map(f => [issue(f), f]));
  for (const f of candidate.findings) {
    const key = issue(f);
    if (seen.has(key)) fail("schema", "duplicate issue " + key);
    seen.add(key);
    const list = listForRule.get(f.rule);
    if (list && !f.citations.some(c => c.kind === "irdai-list" && c.list === list)) {
      fail("authority", "missing exact list for " + key);
    }
    for (const c of f.citations) {
      if (!registered(c, policy)) fail("authority", "unregistered citation " + citationKey(c));
      if (c.kind !== "policy-clause" && c.applicability === "confirmed" &&
          !goldFindings.get(key)?.citations.some(known => citationKey(known) === citationKey(c))) {
        fail("authority", "applicability is unverified for " + key + " " + citationKey(c));
      }
    }
    if (f.disputedPaise === null) continue;
    const ids = [...new Set(f.lineIds)];
    const base = ids.length ? ids.reduce((total, id) => total + (rowBases.get(id) ?? 0), 0) : claimBase;
    const referenceBase = ids.length ? ids.reduce((total, id) => total + (referenceBases.get(id) ?? 0), 0) : referenceClaimBase;
    if (!money(f.disputedPaise) || f.disputedPaise > Math.min(base, referenceBase) ||
        (f.status !== "confirmed" && f.disputedPaise > 0)) fail("financial", "unsupported disputed paise for " + key);
    if (f.inLetter && f.status === "confirmed") {
      const byScope = supportByScope[f.recipient];
      const scope = JSON.stringify(ids.sort());
      byScope.set(scope, Math.max(byScope.get(scope) ?? 0, f.disputedPaise));
    }
  }
  const potential = rec.status === "complete" && rec.expected && rec.observed
    ? Math.max(0, rec.expected.approved - rec.observed.approved) : 0;
  for (const r of recipients) {
    const requested = candidate.requestedPaise[r] ?? 0;
    const supported = [...supportByScope[r].values()].reduce((total, amount) => total + amount, 0);
    if (!money(requested) || !money(supported) || requested > supported ||
        (r === "HOSPITAL" && rec.expected && requested > rec.expected.deducted) ||
        (r === "INSURER_GRO" && requested > potential)) fail("financial", "unsupported request for " + r);
  }
  const combined = (candidate.requestedPaise.HOSPITAL ?? 0) + (candidate.requestedPaise.INSURER_GRO ?? 0);
  if (combined > Math.min(claimBase, referenceClaimBase)) fail("financial", "combined requests exceed billed");
  return [...failures];
}

export function scoreCandidate(value: unknown, gold: Candidate, policy: ReadonlySet<string>, externalFailures: string[] = []) {
  const candidate = validateCandidate(value);
  const failures: string[] = [];
  const citation = count(), paise = count(), routing = count(), abstention = count();
  function mark(metric: Count, correct: boolean, label: string) {
    metric.total++;
    if (correct) metric.correct++;
    else failures.push(label);
  }
  function compareBalance(got: Balance | undefined | null, expected: Balance | undefined | null, label: string) {
    if (!got && !expected) return;
    for (const amount of amounts) mark(paise, got?.[amount] === expected?.[amount],
      label + " " + amount + " expected " + expected?.[amount] + ", got " + got?.[amount]);
  }
  const found = new Map(candidate.findings.map(f => [issue(f), f]));
  const expected = new Map(gold.findings.map(f => [issue(f), f]));
  let truePositives = 0;
  for (const key of new Set([...expected.keys(), ...found.keys()])) {
    const actual = found.get(key);
    const target = expected.get(key);
    if (actual && target) truePositives++;
    else failures.push((target ? "missing " : "unexpected ") + "issue " + key);
    const actualCitations = actual?.citations.map(citationKey) ?? [];
    const targetCitations = new Set(target?.citations.map(citationKey));
    const citationMatches = [...new Set(actualCitations)].filter(c => targetCitations.has(c)).length;
    citation.correct += citationMatches;
    citation.total += Math.max(actualCitations.length, targetCitations.size);
    if (citationMatches !== Math.max(actualCitations.length, targetCitations.size)) failures.push("citation mismatch " + key);
    mark(paise, actual?.disputedPaise === target?.disputedPaise,
      "disputed paise " + key + " expected " + target?.disputedPaise + ", got " + actual?.disputedPaise);
    mark(routing, actual?.recipient === target?.recipient && actual?.inLetter === target?.inLetter,
      "routing " + key + " expected " + target?.recipient + "/" + target?.inLetter + ", got " + actual?.recipient + "/" + actual?.inLetter);
    // Missing issues fail even if their omission happened to prevent an unsupported request.
    const defers = (f?: Finding) => f?.status === "review" || f?.status === "abstain";
    mark(abstention, !!actual && !!target && defers(actual) === defers(target),
      "status " + key + " expected " + target?.status + ", got " + actual?.status);
  }
  const rows = new Map(candidate.lines.map(row => [row.id, row]));
  const targetRows = new Map(gold.lines.map(row => [row.id, row]));
  for (const id of new Set([...rows.keys(), ...targetRows.keys()])) compareBalance(rows.get(id), targetRows.get(id), "row " + id);
  for (const side of sides) compareBalance(candidate.reconciliation[side], gold.reconciliation[side], side + " claim");
  for (const r of recipients) mark(paise, candidate.requestedPaise[r] === gold.requestedPaise[r],
    r + " request expected " + gold.requestedPaise[r] + ", got " + candidate.requestedPaise[r]);
  const reconciliation = count(), edition = count();
  mark(reconciliation, candidate.reconciliation.status === gold.reconciliation.status, "reconciliation status");
  mark(edition, candidate.edition === gold.edition, "audit edition");
  return {
    citation, paise, routing, abstention, reconciliation, edition,
    precision: { correct: truePositives, total: candidate.findings.length },
    recall: { correct: truePositives, total: gold.findings.length },
    cleanFalsePositives: gold.findings.length ? null : candidate.findings.length,
    review: {
      expected: gold.findings.filter(f => f.status === "review").length,
      taggedReview: candidate.findings.filter(f => f.status === "review").length,
      taggedAbstain: candidate.findings.filter(f => f.status === "abstain").length,
    },
    hardGates: [...gates(candidate, gold, policy), ...externalFailures], failures,
  };
}
