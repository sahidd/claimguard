import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildPrompt, fixtures, benchmarkRoot } from "./dist/bench/inputs.js";
import { outputSchema } from "./dist/bench/contract.js";
import { publicEvents } from "./dist/bench/privacy.js";

const matrix = [
  ["luna-low", "gpt-6-luna", "low"],
  ["sol-low", "gpt-6.2-sol", "low"],
  ["sol-high", "gpt-6.2-sol", "high"],
  ["astra-high", "gpt-6.3-astra", "high"],
];
const binary = process.argv[2];
if (!binary || !existsSync(binary)) throw new Error("Pass the installed Codex executable path");
const repo = resolve(benchmarkRoot, "..");
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const commit = git("rev-parse", "HEAD");
if (git("status", "--porcelain", "--untracked-files=no")) throw new Error("Commit candidate inputs and tracked changes first");
const version = execFileSync(binary, ["--version"], { encoding: "utf8" }).trim();
const results = join(benchmarkRoot, "results");
const work = mkdtempSync(join(tmpdir(), "claimguard-m52-"));
const schema = join(work, "output.schema.json");
const missing = "unavailable";
const writeJson = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
writeJson(schema, outputSchema);
mkdirSync(results, { recursive: true });

const disabled = [
  "shell_tool", "unified_exec", "apps", "plugins", "hooks", "browser_use", "computer_use",
  "in_app_browser", "code_mode_host", "memories", "daemon_auto_start", "model_catalog_in_context",
];
const flags = [
  "--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check",
  "--sandbox", "read-only", "--web-search", "disabled", "--no-subagents",
  "--no-read-memories", "--reasoning-summary", "none", "--json", "--color", "never",
  "-c", 'approval_policy="never"', "-c", "project_doc_max_bytes=0",
  ...disabled.flatMap(feature => ["--disable", feature]),
];
const quota = /rate[_ -]?limit|usage[_ -]?limit|quota[_ -]?(?:exceeded|error|limit|reached)|too many requests|credits exhausted|(?:HTTP|status)\s*429/i;
const unsupported = /(?:model|reasoning effort).{0,160}(?:does not exist|not (?:available|supported|allowed|found|enabled)|no access|unsupported)|(?:unsupported|unknown|invalid) (?:model|reasoning effort)/i;
const authFailure = /(?:sign|log) in (?:first|again)|not logged in|authentication required|token (?:expired|revoked)|(?:HTTP|status)\s*401/i;
const cutoffs = new Set(["quota", "cli-error", "auth-required"]);

function parseEvents(raw) {
  return raw.split(/\r?\n/).filter(Boolean).flatMap(line => {
    try { return [JSON.parse(line)]; }
    catch { return []; }
  });
}

function diagnostic(events, stderr) {
  return [stderr, ...events.filter(e => ["error", "turn.failed"].includes(e.type))
    .map(e => e.message ?? e.error?.message ?? JSON.stringify(e))].join("\n");
}

function execute(args, cwd, prompt) {
  return new Promise(resolveRun => {
    // CLI auth comes from the existing ChatGPT sign-in. Do not pass API-key overrides.
    const env = { ...process.env };
    delete env.OPENAI_API_KEY;
    delete env.CODEX_API_KEY;
    const processRun = spawn(binary, args, { cwd, env, windowsHide: true });
    let raw = "", stderr = "", pending = "";
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; processRun.kill(); }, 240_000);
    processRun.stdout.setEncoding("utf8").on("data", chunk => {
      raw += chunk;
      pending += chunk;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      if (quota.test(diagnostic(parseEvents(lines.join("\n")), ""))) processRun.kill();
    });
    processRun.stderr.setEncoding("utf8").on("data", chunk => {
      stderr += chunk;
      if (quota.test(stderr)) processRun.kill();
    });
    processRun.stdin.on("error", error => {
      if (error.code !== "EPIPE" && error.code !== "ERR_STREAM_DESTROYED") stderr += String(error);
    });
    processRun.on("error", error => { stderr += String(error); });
    processRun.on("close", code => {
      clearTimeout(timer);
      resolveRun({ code, raw, stderr, timedOut });
    });
    processRun.stdin.end(prompt, "utf8");
  });
}

function sessionSettings(events, stderr) {
  const settings = events.find(event => event.type === "thread.started" || event.type === "turn.started");
  return {
    actualModel: settings?.model ?? /^model:\s*(\S+)/im.exec(stderr)?.[1] ?? missing,
    actualEffort: settings?.reasoning_effort ?? /^reasoning effort:\s*(\S+)/im.exec(stderr)?.[1] ?? missing,
  };
}

const matrixPath = join(results, "matrix.json");
if (existsSync(matrixPath)) throw new Error("Matrix artifacts already exist; preserve them before starting a new experiment");
const manifest = {
  commit, fixtureTree: git("rev-parse", "HEAD:benchmarks/fixtures/cases"),
  cliVersion: version, order: fixtures.map(f => f.name), configurations: matrix, flags,
  promptSha256: Object.fromEntries(fixtures.map(f => [f.name, createHash("sha256").update(buildPrompt(f)).digest("hex")])),
  schemaSha256: createHash("sha256").update(JSON.stringify(outputSchema)).digest("hex"),
  attempts: [], cutoff: null,
};
writeJson(matrixPath, manifest);

matrixLoop: for (const [id, model, effort] of matrix) {
  const dir = join(results, id);
  mkdirSync(dir, { recursive: true });
  for (const fixture of fixtures) {
    console.log(id, fixture.name, "starting");
    const cwd = mkdtempSync(join(work, "session-"));
    const prefix = join(dir, fixture.name);
    const last = join(work, id + "-" + fixture.name + ".last");
    const started = new Date();
    const result = await execute([
      "exec", ...flags, "--model", model, "--effort", effort, "--cd", cwd,
      "--output-schema", schema, "--output-last-message", last, "-",
    ], cwd, buildPrompt(fixture));
    const ended = new Date();
    const events = parseEvents(result.raw);
    const message = diagnostic(events, result.stderr);
    const end = events.findLast(e => e.type === "turn.completed");
    const tools = new Set(events.filter(e => e.item?.type && !["agent_message", "reasoning", "error", "todo_list"].includes(e.item.type))
      .map(e => e.item.id ?? e.item.type));
    const final = existsSync(last) ? readFileSync(last, "utf8") : events.findLast(e => e.item?.type === "agent_message")?.item.text;
    let parsed = false;
    if (final) {
      writeFileSync(prefix + ".answer.txt", final);
      try {
        writeJson(prefix + ".json", JSON.parse(final));
        parsed = true;
      } catch { /* The raw answer is retained for the schema hard gate. */ }
    }
    const status = quota.test(message) ? "quota" : authFailure.test(message) ? "auth-required"
      : unsupported.test(message) ? "unavailable"
      : result.code === 0 && end && parsed ? "completed"
      : result.code === 0 && end ? "invalid-output" : "cli-error";
    writeFileSync(prefix + ".raw.jsonl", publicEvents(result.raw));
    if (result.stderr) writeFileSync(prefix + ".stderr.txt", result.stderr);
    writeJson(prefix + ".meta.json", {
      requestedModel: model, requestedEffort: effort, ...sessionSettings(events, result.stderr),
      cliVersion: version, commit, status, exitCode: result.code, timedOut: result.timedOut,
      startedAt: started.toISOString(), endedAt: ended.toISOString(), milliseconds: ended - started,
      tokens: end?.usage ?? missing, cost: end?.cost ?? end?.usage?.cost ?? missing, toolCalls: tools.size,
    });
    manifest.attempts.push({ configuration: id, case: fixture.name, status });
    if (cutoffs.has(status)) manifest.cutoff = { configuration: id, case: fixture.name, status };
    writeJson(matrixPath, manifest);
    console.log(id, fixture.name, status, Math.round((ended - started) / 1000) + "s");
    if (manifest.cutoff) break matrixLoop;
    if (status === "unavailable") break;
  }
}
