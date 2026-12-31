import { expect, it } from "vitest";
import { publicEvents } from "../src/bench/privacy.js";

it("redacts session identifiers while preserving event evidence and token counts", () => {
  const output = '{"type":"turn.completed","usage":{"input_tokens":123}}';
  const raw = '{"type":"thread.started","thread_id":"synthetic","account_id": "test"}\n' + output;
  const sanitized = publicEvents(raw);
  expect(sanitized).toBe('{"type":"thread.started","thread_id":"[redacted]","account_id": "[redacted]"}\n' + output);
  expect(publicEvents(sanitized)).toBe(sanitized);
});
