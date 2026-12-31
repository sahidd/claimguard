import { useEffect, useRef, useState } from "react";
import { readImportText } from "./import-text.js";
import { extractPdfText } from "./pdf-text.js";
import type { PageText } from "@claimguard/bill-parser";

export function DocumentInput({ label, initialText = "", onImport }: {
  label: string;
  initialText?: string;
  onImport: (value: string | PageText[]) => void;
}) {
  const [text, setText] = useState(initialText);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function paste() {
    pending.current?.abort();
    setStatus("");
    setError("");
    if (!text.trim()) return setError("Paste text or select a file.");
    if (new TextEncoder().encode(text).length > 5 * 1024 * 1024) return setError("Pasted text exceeds 5 MiB.");
    onImport(text);
  }
  async function open(file: File) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setError("");
    setStatus("Reading file locally…");
    try {
      const pdf = /\.pdf$/i.test(file.name);
      if (!pdf && !/\.(txt|csv|tsv|json)$/i.test(file.name)) throw new Error("Choose a PDF, TXT, CSV, TSV or JSON file.");
      const data = pdf ? await extractPdfText(file, controller.signal) : await readImportText(file);
      if (controller.signal.aborted) return;
      onImport(data);
      setText(typeof data === "string" ? data : data.flatMap(page => page.lines).join("\n"));
      setStatus(pdf ? "PDF text imported. To supply OCR or repair the extracted text, edit the text area and import it again." : "File imported.");
    } catch (error) {
      if (controller.signal.aborted) return;
      setStatus("");
      setError(error instanceof Error ? error.message : "The file could not be read.");
    }
  }
  return <section className="panel">
    <h3>{label}</h3>
    <label>Open {label.toLowerCase()} file
      <input type="file" accept=".pdf,.txt,.csv,.tsv,.json" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void open(file);
      }} />
    </label>
    <p className="muted">PDF up to 20 MiB and 150 pages. UTF-8 text files up to 5 MiB.</p>
    <label>Paste {label.toLowerCase()} or OCR text<textarea spellCheck={false} autoComplete="off" rows={4} value={text} onChange={event => setText(event.target.value)} /></label>
    <button type="button" onClick={paste}>Import {label.toLowerCase()} text</button>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
