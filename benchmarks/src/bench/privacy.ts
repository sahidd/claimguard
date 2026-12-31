// Keep CLI evidence and timing intact without publishing session identifiers.
export function publicEvents(raw: string): string {
  return raw.replace(/("(?:thread|session|account)_id"\s*:\s*)"(?:[^"\\]|\\.)*"/gi, '$1"[redacted]"');
}
