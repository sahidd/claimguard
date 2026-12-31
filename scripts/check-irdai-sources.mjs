import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const lockfile = new URL("../packages/irdai-catalog/sources.lock.json", import.meta.url);
const { sources } = JSON.parse(await readFile(lockfile, "utf8"));
assert(Array.isArray(sources) && sources.length > 0, "Expected a nonempty sources list");
for (const { name, url, fetchedOn, sha256 } of sources) {
  assert(typeof name === "string" && name.length > 0, "Missing source name");
  assert.equal(new URL(url).protocol, "https:", `Expected an HTTPS URL for ${name}`);
  assert.match(fetchedOn, /^\d{4}-\d{2}-\d{2}$/, `Invalid baseline date for ${name}`);
  assert.match(sha256, /^[0-9a-f]{64}$/, `Invalid baseline hash for ${name}`);
}

async function checkSource({ name, url, fetchedOn, sha256 }) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.toString("ascii", 0, 5) !== "%PDF-") {
      throw new Error("The response is missing the PDF signature");
    }

    const observed = createHash("sha256").update(bytes).digest("hex");
    if (observed === sha256) return { message: `Unchanged: ${name}` };
    return {
      failed: true,
      message: `Changed: ${name}\n  URL: ${url}\n  Expected (${fetchedOn}): ${sha256}\n  Observed: ${observed}`,
    };
  } catch (error) {
    const detail = error.cause?.code ? `${error.message} (${error.cause.code})` : error.message;
    return { failed: true, message: `Unavailable: ${name}\n  URL: ${url}\n  Error: ${detail}` };
  }
}

const results = await Promise.all(sources.map(checkSource));
for (const result of results) {
  console.log(result.message);
}
const failures = results.filter(result => result.failed).length;
console.log(`${results.length - failures}/${results.length} sources match the committed baseline.`);
if (failures) process.exitCode = 1;
