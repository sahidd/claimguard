import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { parseHospitalBill, parseHospitalBillText, parseTpaSettlement, parseTpaSettlementText } from "@claimguard/bill-parser";
import type { PageText } from "@claimguard/bill-parser";
import { auditBillVsTpaSettlement, auditHospitalBill } from "@claimguard/policy-engine";
import type { EngineReport } from "@claimguard/policy-engine";
import { DocumentInput } from "./DocumentInput.js";
import { BillRows, ImportIssues, reviewedBill, reviewedSettlement, SettlementRows } from "./Review.js";
import { makePolicy, moneyText } from "./policy.js";
import { PolicyFields, policyValues } from "./PolicyForm.js";
import { Results } from "./Results.js";
import { Letters } from "./Letters.js";
import { samples } from "./samples.js";
import type { Mode } from "./samples.js";

type Sample = typeof samples[number];
type ImportValue = string | PageText[];
const billImport = (value: ImportValue) => typeof value === "string" ? parseHospitalBill(value) : parseHospitalBillText(value);
const tpaImport = (value: ImportValue) => typeof value === "string" ? parseTpaSettlement(value) : parseTpaSettlementText(value);

export function App() {
  const [session, setSession] = useState(0);
  const [mode, setMode] = useState<Mode>();
  const [sample, setSample] = useState<Sample>();
  const [cleared, setCleared] = useState(false);
  useEffect(() => {
    if (!mode && session) document.getElementById("welcome")?.focus();
  }, [mode, session]);
  function reset() {
    setMode(undefined);
    setSample(undefined);
    setSession(value => value + 1);
    setCleared(true);
  }
  function start(next: Mode) {
    setMode(next);
    setCleared(false);
  }
  return <>
    <header className="top"><div className="frame top-content">
      <div className="brand"><span className="brand-mark" aria-hidden="true">✓</span><span>ClaimGuard</span></div>
      <button type="button" className="secondary" onClick={reset}>Clear session</button>
    </div></header>
    <main className="frame">
      <section className="intro">
        <h1 id="welcome" tabIndex={-1}>Review a hospital claim</h1>
        <p>Check billed charges and TPA deductions, then draft a request backed by the audit findings.</p>
        {cleared && <p role="status">Session cleared.</p>}
      </section>
      {!mode ? <>
        <div className="split start">
          <section className="panel"><h2>Audit a hospital bill</h2>
            <p>Check for repeated charges, arithmetic issues, and items that may belong in another charge.</p>
            <button type="button" onClick={() => start("bill")}>Audit a hospital bill</button>
            <details><summary>Try a sample bill</summary>
              {samples.filter(item => item.mode === "bill").map(item => <SampleButton key={item.id} sample={item} select={setSample} start={start} />)}
            </details>
          </section>
          <section className="panel"><h2>Compare with a TPA settlement</h2>
            <p>Match settlement rows to charges and check deductions against verified policy terms.</p>
            <button type="button" onClick={() => start("settlement")}>Audit bill against TPA settlement</button>
            <details><summary>Try a sample settlement</summary>
              {samples.filter(item => item.mode === "settlement").map(item => <SampleButton key={item.id} sample={item} select={setSample} start={start} />)}
            </details>
          </section>
        </div>
      </> : <Workflow key={session} mode={mode} setMode={setMode} sample={sample}
        back={() => { setMode(undefined); setSample(undefined); setSession(value => value + 1); }} />}
    </main>
    <footer className="frame">Synthetic demo data · runs entirely in your browser · not legal or medical advice</footer>
  </>;
}

function SampleButton({ sample, select, start }: { sample: Sample; select: (sample: Sample) => void; start: (mode: Mode) => void }) {
  return <div className="sample">
    <button className="secondary" type="button" onClick={() => { select(sample); start(sample.mode); }}>{sample.title}</button>
    <p className="muted">{sample.detail}</p>
  </div>;
}

function Workflow({ mode, setMode, sample, back }: { mode: Mode; setMode: (mode: Mode) => void; sample: Sample | undefined; back: () => void }) {
  const [bill, setBill] = useState(() => sample ? billImport(sample.bill) : undefined);
  const [settlement, setSettlement] = useState(() => sample && "settlement" in sample ? tpaImport(sample.settlement) : undefined);
  const [admission, setAdmission] = useState(bill?.document.admission ?? "");
  const [billVersion, setBillVersion] = useState(0);
  const [tpaVersion, setTpaVersion] = useState(0);
  const [report, setReport] = useState<EngineReport>();
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => { document.getElementById("workflow-title")?.focus(); }, []);
  useEffect(() => { if (report) document.getElementById("results-title")?.focus(); }, [report]);
  function invalidate() {
    setConfirmed(false);
    setReport(undefined);
    setSelected([]);
    setError("");
  }
  function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bill || !confirmed || (mode === "settlement" && !settlement)) return;
    setError("");
    setReport(undefined);
    try {
      const fields = new FormData(event.currentTarget);
      const revised = reviewedBill(bill.document, fields);
      const policy = makePolicy(policyValues(fields), revised.lines, revised.admission, revised.discharge);
      const incompleteImport = [bill, mode === "settlement" ? settlement : undefined].some(result =>
        result && (result.unparsedLines.length > 0 || result.issues.length > 0));
      const options = { confirmedImport: true, incompleteImport, reviewedSettlement: mode === "settlement" && !incompleteImport };
      const next = mode === "settlement" && settlement ? auditBillVsTpaSettlement(revised,
        reviewedSettlement(settlement.document, fields, revised), policy, options) : auditHospitalBill(revised, policy, options);
      setReport(next);
      setSelected(next.findings.filter(finding => finding.exportable).map(finding => finding.id));
      setRevision(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The audit could not be completed. Review the inputs.");
    }
  }
  return <>
    <div className="row-actions">
      <button type="button" className="link" onClick={back}>Back to start</button>
      <label>Audit mode<select value={mode} onChange={event => { setMode(event.target.value as Mode); invalidate(); }}>
        <option value="bill">Single bill</option><option value="settlement">Bill and TPA settlement</option>
      </select></label>
    </div>
    <h2 id="workflow-title" tabIndex={-1}>Import documents</h2>
    {sample && <p className="notice">Synthetic sample · {sample.title}</p>}
    <div className="split">
      <DocumentInput label="Hospital bill" initialText={sample?.bill ?? ""} onImport={value => {
        const result = billImport(value);
        invalidate();
        setBill(result);
        setAdmission(result.document.admission ?? "");
        setBillVersion(version => version + 1);
      }} />
      {mode === "settlement" && <DocumentInput label="TPA settlement" initialText={sample && "settlement" in sample ? sample.settlement : ""}
        onImport={value => { invalidate(); setSettlement(tpaImport(value)); setTpaVersion(version => version + 1); }} />}
    </div>

    {bill && <form autoComplete="off" onSubmit={run} onChange={event => {
      if (event.target !== event.currentTarget.elements.namedItem("reviewed")) invalidate();
    }}>
      <h2>Review before auditing</h2>
      <section className="panel" key={billVersion}>
        <h3>Hospital bill review</h3>
        <ImportIssues result={bill} />
        <div className="fields">
          <label>Admission date<input type="date" name="admission" value={admission} onChange={event => setAdmission(event.target.value)} /></label>
          <label>Discharge date<input type="date" name="discharge" defaultValue={bill.document.discharge} /></label>
          <label>Declared bill total (INR)<input name="bill-total" inputMode="decimal" defaultValue={moneyText(bill.document.statedTotal?.paise)} /></label>
          <label>Room category<input name="room-category" defaultValue={bill.document.roomCategory} /></label>
        </div>
        <BillRows bill={bill.document} />
      </section>
      {mode === "settlement" && (settlement ? <section className="panel" key={"settlement-" + tpaVersion}>
        <h3>TPA settlement review</h3>
        <ImportIssues result={settlement} />
        <SettlementRows settlement={settlement.document} />
      </section> : <p className="notice">Import the TPA settlement above to compare the documents.</p>)}
      <PolicyFields key={"policy-" + billVersion} admission={admission} daily={moneyText(bill.document.roomRatePerDayPaise)} />
      <div className="panel">
        <label className="check"><input type="checkbox" name="reviewed" checked={confirmed}
          onChange={event => { setConfirmed(event.target.checked); if (!event.target.checked) setReport(undefined); }} />
          I reviewed the imported rows, dates, totals, room category and any confirmed mappings.</label>
        <button type="submit" disabled={!confirmed || (mode === "settlement" && !settlement)}>Run audit</button>
        {error && <p role="alert">{error}</p>}
      </div>
    </form>}
    {report && <>
      <Results report={report} selected={selected} toggle={id => setSelected(ids =>
        ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id])} />
      <Letters key={revision} report={report} selected={selected} />
    </>}
  </>;
}
