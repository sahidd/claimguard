import type { PageText } from "@claimguard/bill-parser";
import { getDocument, PDFWorker } from "pdfjs-dist";
import workerSource from "pdfjs-dist/build/pdf.worker.min.mjs?raw";

export async function extractPdfText(file: Blob, signal?: AbortSignal): Promise<PageText[]> {
  if (file.size > 20 * 1024 * 1024) throw new Error("PDF exceeds 20 MiB");
  signal?.throwIfAborted();
  const data = await file.arrayBuffer();
  signal?.throwIfAborted();
  const url = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
  try {
    const port = new Worker(url, { type: "module" });
    const worker = PDFWorker.create({ port, verbosity: 0 });
    const task = getDocument({
      data, worker, useWorkerFetch: false, useWasm: false, disableFontFace: true,
      stopAtErrors: true, verbosity: 0,
    });
    const cancel = () => { void task.destroy().catch(() => {}); };
    signal?.addEventListener("abort", cancel, { once: true });
    try {
      const pdf = await task.promise;
      if (pdf.numPages > 150) throw new Error("PDF exceeds 150 pages");
      const result: PageText[] = [];
      for (let page = 1; page <= pdf.numPages; page++) {
        signal?.throwIfAborted();
        const sheet = await pdf.getPage(page);
        const { items } = await sheet.getTextContent();
        const lines: string[] = [];
        let line = "";
        let previousY = 0;
        let right = 0;
        for (const item of items) {
          if (!("str" in item)) continue;
          const x = item.transform[4];
          const y = item.transform[5];
          const height = Math.max(item.height, 1);
          if (line && Math.abs(y - previousY) > height * 0.6) {
            lines.push(line);
            line = "";
          }
          if (item.str.trim()) {
            if (line && x - right > height) line += "\t";
            else if (line && x - right > height * 0.15) line += " ";
            line += item.str;
            previousY = y;
            right = x + item.width;
          }
          if (item.hasEOL && line) {
            lines.push(line);
            line = "";
          }
        }
        if (line) lines.push(line);
        result.push({ page, lines });
        sheet.cleanup();
      }
      return result;
    } finally {
      signal?.removeEventListener("abort", cancel);
      try { await task.destroy(); } finally {
        worker.destroy();
        port.terminate();
      }
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
