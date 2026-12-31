import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { outputSchema } from "./contract.js";
import { benchmarkRoot, buildPrompt, fixtures, readInputs } from "./inputs.js";
import { engineCandidate, goldCandidate } from "./reference.js";
import { policyAuthorities, scoreCandidate } from "./score.js";

export const configurations = [
  { id: "luna-low", model: "gpt-6-luna", effort: "low" },
  { id: "sol-low", model: "gpt-6.2-sol", effort: "low" },
  { id: "sol-high", model: "gpt-6.2-sol", effort: "high" },
  { id: "astra-high", model: "gpt-6.3-astra", effort: "high" },
] as const;

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
const resultsRoot = join(benchmarkRoot, "results");
const promptRoot = join(benchmarkRoot, ".prompts");

function prompts() {
  mkdirSync(promptRoot, { recursive: true });
  for (const fixture of fixtures) writeFileSync(join(promptRoot, fixture.name + ".prompt.md"), buildPrompt(fixture));
  writeJson(join(promptRoot, "output.schema.json"), outputSchema);
}

function manual() {
  const dir = join(resultsRoot, "manual");
  mkdirSync(dir, { recursive: true });
  for (const config of configurations) {
    for (const fixture of fixtures) writeFileSync(join(dir, config.id + "-" + fixture.name + ".prompt.md"), buildPrompt(fixture));
  }
  writeFileSync(join(dir, "README.md"), [
    "# Manual M5.2 prompts", "",
    "Open a fresh session per file. Select the listed model and effort, paste only the file contents, and keep tools off. " +
    "Use the fixture order shown below. Save the JSON answer as `benchmarks/results/<config>/<case>.json`.", "",
    ...configurations.map(c => "- `" + c.id + "` → `" + c.model + "`, " + c.effort), "",
    "Fixture order follows the numeric prefixes " + fixtures.map(f => f.name.slice(0, 2)).join(", ") + ".", "",
    "Record the displayed model and effort, timestamps, and any unavailable setting alongside the answer in `<case>.meta.json`.",
    "Stop on a quota or rate-limit error and retain completed outputs.", "",
  ].join("\n"));
}

type Score = ReturnType<typeof scoreCandidate>;
const metrics = ["citation", "paise", "precision", "recall", "abstention", "routing", "reconciliation", "edition"] as const;
type Outcome = { case: string; metadata: unknown; score?: Score; error?: string };

function scoreRun(dir?: string): Outcome[] {
  return fixtures.map(fixture => {
    const metadataPath = dir && join(dir, fixture.name + ".meta.json");
    const metadata = metadataPath && existsSync(metadataPath) ? readJson(metadataPath) : null;
    const path = dir && join(dir, fixture.name + ".json");
    if (path && !existsSync(path)) return { case: fixture.name, metadata, error: "missing result" };
    const policy = policyAuthorities(readPolicyJson(fixture));
    const gold = goldCandidate(fixture);
    const external = metadata && typeof metadata === "object" && "toolCalls" in metadata &&
      typeof metadata.toolCalls === "number" && metadata.toolCalls > 0 ? ["data egress protocol: candidate used tools"] : [];
    try {
      const candidate = path ? readJson(path) : engineCandidate(fixture);
      return { case: fixture.name, metadata, score: scoreCandidate(candidate, gold, policy, external) };
    } catch (error) {
      if (!path) throw error;
      return { case: fixture.name, metadata, error: "hard gate (schema): " + String(error) };
    }
  });
}

function readPolicyJson(fixture: typeof fixtures[number]) {
  return JSON.parse(readInputs(fixture).policy);
}

function totals(scores: Score[]) {
  return Object.fromEntries(metrics.map(metric => [metric, scores.reduce((sum, score) => ({
    correct: sum.correct + score[metric].correct, total: sum.total + score[metric].total,
  }), { correct: 0, total: 0 })]));
}

function summary(outcomes: Outcome[]) {
  const scores = outcomes.flatMap(row => row.score ? [row.score] : []);
  return {
    scored: scores.length, planned: fixtures.length,
    gateFailures: scores.filter(s => s.hardGates.length > 0).length +
      outcomes.filter(row => row.error?.startsWith("hard gate")).length,
    counts: totals(scores),
    cleanFalsePositives: scores.flatMap(s => s.cleanFalsePositives === null ? [] : [s.cleanFalsePositives]),
  };
}

function paired(before: Outcome[], after: Outcome[]) {
  const pairs = before.flatMap(row => {
    const other = after.find(right => row.case === right.case);
    return row.score && other?.score ? [{ a: row.score, b: other.score }] : [];
  });
  return {
    cases: pairs.length,
    before: totals(pairs.map(p => p.a)), after: totals(pairs.map(p => p.b)),
  };
}

function report(root: string) {
  const baseline = scoreRun();
  const existing = existsSync(root) ? readdirSync(root, { withFileTypes: true }) : [];
  const runs = Object.fromEntries(configurations.map(c => [
    c.id, existing.some(e => e.isDirectory() && e.name === c.id) ? scoreRun(join(root, c.id)) : [],
  ]));
  return {
    baseline: { summary: summary(baseline), cases: baseline },
    configurations: configurations.map(c => {
      const run = runs[c.id] ?? [];
      return { ...c, summary: summary(run), cases: run };
    }),
    paired: [["sol-low", "sol-high"], ["sol-high", "astra-high"], ["luna-low", "sol-low"]].map(([a, b]) => ({
      beforeConfig: a, afterConfig: b, ...paired(runs[a!] ?? [], runs[b!] ?? []),
    })),
  };
}

const [command, path] = process.argv.slice(2);
if (command === "prompts") prompts();
else if (command === "manual") manual();
else if (command === "score") console.log(JSON.stringify(scoreRun(path ? resolve(path) : undefined), null, 2));
else if (command === "report") {
  const result = report(path ? resolve(path) : resultsRoot);
  console.log(JSON.stringify(result, null, 2));
} else throw new Error("Use prompts, manual, score [results-dir], or report [results-root]");
