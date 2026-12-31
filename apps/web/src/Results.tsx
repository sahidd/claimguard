import type { EngineReport, Finding, Waterfall } from "@claimguard/policy-engine";
import type { Citation } from "@claimguard/irdai-catalog";
import { rupees } from "./policy.js";
import { lineAnchor } from "./Review.js";

function openRow(side: string, id: string) {
  const row = document.getElementById(lineAnchor(side, id));
  if (row instanceof HTMLDetailsElement) {
    row.open = true;
    row.scrollIntoView?.({ block: "center" });
    row.querySelector("summary")?.focus();
  }
}

function CitationView({ citation }: { citation: Citation }) {
  if (citation.kind === "policy-clause") return <span>Policy {citation.version} · Clause {citation.clause}</span>;
  const link = /^https:\/\/(?:taxguru\.in|gicpensioners\.com|stableinvestor\.com)\/[a-z0-9%#=._/-]+$/i.test(citation.sourceUrl);
  return <span>{citation.circular} · {citation.kind === "irdai-list" ?
    <> {citation.circularVersion} · Annexure {citation.annexure} · List {citation.list}, Item {citation.itemNumber} · page {citation.page}</> :
    <> {citation.version} · {citation.clause}</>} · {citation.applicability}
    {link && <> · <a href={citation.sourceUrl} target="_blank" rel="noopener noreferrer">Read source (new tab)</a></>}</span>;
}

function FindingCard({ finding, checked, toggle }: { finding: Finding; checked: boolean; toggle: () => void }) {
  return <article className="finding">
    <p className="finding-meta"><strong>{finding.severity}</strong> · {finding.rule}
      {finding.evidenceStatus !== "REVIEW" && finding.evidenceStatus !== "CONFIRMED" && " · " + finding.evidenceStatus}</p>
    <p>{finding.message}</p>
    {finding.calculation && <p className="calculation">{finding.calculation}</p>}
    {finding.evidence.length > 0 && <details><summary>Evidence locations</summary><ul>{finding.evidence.map((source, index) =>
      <li key={index}>{source.locator}{source.excerpt && <pre>{source.excerpt}</pre>}</li>)}</ul></details>}
    {(finding.billLineIds.length > 0 || finding.settlementEntryIds.length > 0) && <div className="row-actions">
      {finding.billLineIds.map(id => <button key={"bill-" + id} type="button" className="link" onClick={() => openRow("bill", id)}>Bill {id}</button>)}
      {finding.settlementEntryIds.map(id => <button key={"tpa-" + id} type="button" className="link" onClick={() => openRow("tpa", id)}>Settlement {id}</button>)}
    </div>}
    {finding.citations.length > 0 && <ul>{finding.citations.map((citation, index) => <li key={index}><CitationView citation={citation} /></li>)}</ul>}
    {finding.reportedCitation && <p>TPA-reported citation · {finding.reportedCitation}</p>}
    {finding.exportable && <label className="check"><input type="checkbox" checked={checked} onChange={toggle} />Include {finding.id} in letter</label>}
  </article>;
}

const metrics = [
  ["totalBilledPaise", "Total billed"], ["invoiceOverstatementPaise", "Invoice overstatement"],
  ["hospitalDisputablePaise", "Hospital-disputable charges"], ["policyValidDeductionsPaise", "Policy-valid deductions"],
  ["insurerDisputablePaise", "Insurer-disputable deductions"], ["expectedNetPayablePaise", "Expected net payable"],
  ["actualTpaApprovedPaise", "Actual TPA approved"], ["potentialRecoveryPaise", "Potential recovery"],
] as const satisfies ReadonlyArray<readonly [keyof Waterfall, string]>;

export function Results({ report, selected, toggle }: { report: EngineReport; selected: string[]; toggle: (id: string) => void }) {
  return <section aria-labelledby="results-title">
    <h2 id="results-title" tabIndex={-1}>Audit findings</h2>
    <p className="muted">{report.catalogVersion} · {report.findings.length} findings</p>
    <div className="split">
      {([["HOSPITAL", "Hospital Billing Desk"], ["INSURER_GRO", "Insurer GRO"]] as const).map(([recipient, label]) =>
        <section className="panel" key={recipient}><h3>{label}</h3>
          {(["confirmed", "review"] as const).map(status => {
            const group = report.findings.filter(finding => finding.recipient === recipient && finding.status === status);
            return <section key={status}><h4>{status === "confirmed" ? "Confirmed" : "Needs review"} ({group.length})</h4>
              {group.length === 0 ? <p className="muted">No findings in this group.</p> :
                group.map(finding => <FindingCard key={finding.id} finding={finding} checked={selected.includes(finding.id)} toggle={() => toggle(finding.id)} />)}
            </section>;
          })}
        </section>)}
    </div>
    <section className="panel">
      <h3>Reconciliation waterfall</h3>
      <p>Comparison status · <strong>{report.reconciliation.status}</strong></p>
      {report.reconciliation.reasons.length > 0 && <ul>{report.reconciliation.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
      <table><caption>Claim-level amounts</caption><thead><tr><th scope="col">Measure</th><th scope="col">Amount</th></tr></thead>
        <tbody>{metrics.map(([key, label]) => <tr key={key}><th scope="row">{label}</th><td>{rupees(report.waterfall[key])}</td></tr>)}</tbody>
      </table>
      {report.waterfall.steps.length > 0 && <details><summary>Calculation steps</summary>
        <ol>{report.waterfall.steps.map((step, index) => <li key={index}>
          {step.kind} · opening {rupees(step.billed)} · deducted {rupees(step.deducted)} · closing {rupees(step.approved)}<br />
          {step.calculation}
        </li>)}</ol>
      </details>}
      {report.matches.length > 0 && <details><summary>Settlement mappings</summary>
        <ul>{report.matches.map((match, index) => <li key={index}>
          {match.status} · bill {match.billLineIds.join(", ") || "—"} · settlement {match.settlementEntryIds.join(", ") || "—"}
        </li>)}</ul>
      </details>}
    </section>
  </section>;
}
