// Decode only after checking the byte length. Keep direct text imports independent of PDF.js.
export async function readImportText(file: Blob): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error("Text import exceeds 5 MiB");
  return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
}
