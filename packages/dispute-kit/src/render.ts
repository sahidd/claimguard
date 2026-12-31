export type Block = { kind: "heading" | "item" | "paragraph"; text: string };

export function inline(text: string): string {
  // Flatten imported lines and neutralize links, including bare domains and emails.
  return text.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ")
    .replace(/\s+/g, " ").trim()
    .replace(/([\p{L}\p{N}])([.。．｡])(?=\p{L})|([@:])(?=[\p{L}/])/gu,
      match => match + "\u200b");
}

export function formatInr(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) throw new RangeError("Invalid paise");
  const amount = BigInt(paise);
  const rupees = String(amount / 100n);
  const head = rupees.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return "₹" + (head ? head + "," : "") + rupees.slice(-3) + "." + String(amount % 100n).padStart(2, "0");
}

export function markdown(blocks: Block[]): string {
  return blocks.map(({ kind, text }) => {
    const escaped = text.replace(/https:\/\/[a-zA-Z0-9./_%#=-]+|[\\<>&\x60*_[\]~#|]/g,
      part => part.startsWith("https://") ? part : "\\" + part);
    return (kind === "heading" ? "## " : kind === "item" ? "- " : "") + escaped;
  }).join("\n\n") + "\n";
}

export function plainText(blocks: Block[]): string {
  return blocks.map(({ kind, text }) => {
    let line = kind === "item" ? "•" : "";
    const lines: string[] = [];
    for (const word of text.split(" ")) {
      if (line && line.length + word.length + 1 > 88) {
        lines.push(line);
        line = kind === "item" ? "  " + word : word;
      } else line += (line ? " " : "") + word;
    }
    lines.push(line);
    return lines.join("\n");
  }).join("\n\n") + "\n";
}
