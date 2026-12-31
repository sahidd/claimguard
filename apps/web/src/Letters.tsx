import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buildDisputeLetters } from "@claimguard/dispute-kit";
import type { DisputeOptions, LetterDraft } from "@claimguard/dispute-kit";
import type { EngineReport } from "@claimguard/policy-engine";

const fields = [
  ["patientName", "Patient name"], ["policyNumber", "Policy number"], ["claimNumber", "Claim number"],
  ["hospitalName", "Hospital name"], ["uhidOrIpNumber", "UHID or IP number"], ["insurerName", "Insurer name"],
  ["tpaName", "TPA name"], ["admissionDate", "Letter admission date"], ["dischargeDate", "Letter discharge date"],
  ["letterDate", "Letter date"],
] as const;

function escalation(draft: LetterDraft): LetterDraft {
  const subject = "Bima Bharosa escalation of health insurance grievance";
  const note = "To the IRDAI grievance team\n\nPlease review the grievance documented below and the insurer's written response, if available.";
  return { ...draft, subject,
    plainText: subject + "\n\n" + note + "\n\nGRO grievance details\n\n" + draft.plainText,
    markdown: "## " + subject + "\n\n" + note + "\n\n### GRO grievance details\n\n" + draft.markdown };
}

export function Letters({ report, selected }: { report: EngineReport; selected: string[] }) {
  const [options, setOptions] = useState<DisputeOptions>({});
  const [variant, setVariant] = useState(false);
  const [status, setStatus] = useState("");
  const urls = useRef(new Map<string, number>());
  const print = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const downloads = urls.current;
    return () => {
      for (const [url, timer] of downloads) {
        window.clearTimeout(timer);
        URL.revokeObjectURL(url);
      }
      downloads.clear();
    };
  }, []);
  const drafts = buildDisputeLetters(report, { ...options, selectedFindingIds: selected });
  function printDraft(text: string) {
    if (!print.current) return;
    print.current.textContent = text;
    window.print();
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Letter copied.");
    } catch {
      setStatus("Clipboard unavailable. Select and copy the draft text.");
    }
  }
  function download(text: string, name: string, format: "txt" | "md") {
    const url = URL.createObjectURL(new Blob([text], { type: format === "md" ? "text/markdown;charset=utf-8" : "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name + "." + format;
    link.click();
    urls.current.set(url, window.setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }, 1000));
    setStatus("Download started.");
  }
  return <section aria-labelledby="letters-title">
    <h2 id="letters-title">Dispute letters</h2>
    <details className="panel"><summary>Optional letter details</summary>
      <div className="fields">{fields.map(([key, label]) => <label key={key}>{label}
        <input type={key.endsWith("Date") ? "date" : "text"} autoComplete="off" value={options[key] ?? ""}
          onChange={event => setOptions({ ...options, [key]: event.target.value })} /></label>)}</div>
    </details>
    <p className="muted">Drafts update with the selected findings. You can edit either format before exporting.</p>
    <div className="split">
      <LetterEditor key={"hospital-" + drafts.hospital.markdown} label="Letter A · Hospital Billing Desk" draft={drafts.hospital}
        name="hospital-billing" copy={copy} download={download} print={printDraft} />
      <div>
        {report.mode === "settlement" && <label className="check"><input type="checkbox" checked={variant}
          onChange={event => setVariant(event.target.checked)} /> Use Bima Bharosa escalation version</label>}
        <LetterEditor key={(variant ? "escalation-" : "insurer-") + drafts.insurer.markdown}
          label={report.mode === "bill" ? "Letter B · Insurer information request" : variant ? "Letter B · Bima Bharosa escalation" : "Letter B · Insurer GRO"}
          draft={variant ? escalation(drafts.insurer) : drafts.insurer} name={variant ? "bima-bharosa" : "insurer"}
          copy={copy} download={download} print={printDraft} />
      </div>
    </div>
    <p role="status">{status}</p>
    {createPortal(<pre className="print-only" ref={print} />, document.body)}
  </section>;
}

function LetterEditor({ label, draft, name, copy, download, print }: {
  label: string; draft: LetterDraft; name: string;
  copy: (value: string) => Promise<void>; download: (value: string, name: string, format: "txt" | "md") => void;
  print: (value: string) => void;
}) {
  const [plain, setPlain] = useState(draft.plainText);
  const [markdown, setMarkdown] = useState(draft.markdown);
  return <section className="panel">
    <h3>{label}</h3>
    <label>Plain-text draft<textarea spellCheck={false} autoComplete="off" rows={14} value={plain} onChange={event => setPlain(event.target.value)} /></label>
    <details><summary>Edit Markdown version</summary>
      <label>Markdown draft<textarea spellCheck={false} autoComplete="off" rows={10} value={markdown} onChange={event => setMarkdown(event.target.value)} /></label>
    </details>
    <div className="row-actions">
      <button type="button" onClick={() => void copy(plain)}>Copy</button>
      <button type="button" onClick={() => download(markdown, name, "md")}>Download .md</button>
      <button type="button" onClick={() => download(plain, name, "txt")}>Download .txt</button>
      <button type="button" onClick={() => print(plain)}>Print / Save as PDF</button>
    </div>
  </section>;
}
