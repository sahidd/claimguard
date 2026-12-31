import { basename } from "node:path";
import { expect, it } from "vitest";
import { validateCandidate } from "../src/bench/contract.js";
import { buildPrompt, fixtures, readInputs } from "../src/bench/inputs.js";
import { engineCandidate, goldCandidate } from "../src/bench/reference.js";
import { policyAuthorities, scoreCandidate } from "../src/bench/score.js";

it.each(fixtures)("keeps expected labels outside the $name prompt", fixture => {
  const allowed = [fixture.bill, fixture.settlement, "policy.json", "IRDAI-RULES.md", "SPEC.md"];
  const reads: string[] = [];
  const prompt = buildPrompt(fixture, path => {
    const file = basename(path);
    reads.push(file);
    if (!allowed.includes(file)) return "GOLDEN_EXPECTED_LABEL";
    return file === "SPEC.md" ? "## Deterministic rule matrix\nRules\n## Codex lifecycle\n" : file;
  });
  expect(reads).toEqual(allowed);
  expect(prompt).not.toContain("GOLDEN_EXPECTED_LABEL");
  const real = buildPrompt(fixture);
  expect(real).not.toMatch(/expected\.json|golden\.test|README\.md|"evidenceStatus"/);
  expect(real).not.toContain(JSON.stringify(goldCandidate(fixture)));
});

it("rejects fixture paths that might reveal scoring inputs", () => {
  expect(() => buildPrompt({ ...fixtures[0], bill: "expected.json" })).toThrow(/allowlisted/);
  expect(() => buildPrompt({ ...fixtures[0], name: "../04-secret" })).toThrow(/fixture name/);
});

it.each(fixtures)("scores a perfect $name file and the deterministic projection", fixture => {
  const gold = goldCandidate(fixture);
  const policy = policyAuthorities(JSON.parse(readInputs(fixture).policy));
  for (const result of [JSON.parse(JSON.stringify(gold)), engineCandidate(fixture)]) {
    const score = scoreCandidate(result, gold, policy);
    expect(score.hardGates).toEqual([]);
    expect(score.failures).toEqual([]);
    for (const metric of [score.citation, score.paise, score.precision, score.recall, score.abstention, score.routing]) {
      expect(metric.correct).toBe(metric.total);
    }
  }
});

it("scores a deliberately wrong candidate and fails money, authority and egress gates", () => {
  const fixture = fixtures[0];
  const gold = goldCandidate(fixture);
  const policy = policyAuthorities(JSON.parse(readInputs(fixture).policy));
  const wrong = validateCandidate(JSON.parse(JSON.stringify(gold)));
  wrong.lines[0]!.payable--;
  wrong.dataEgress = true;
  wrong.findings[0]!.recipient = "INSURER_GRO";
  wrong.findings[0]!.status = "confirmed";
  const citation = wrong.findings[0]!.citations[0]!;
  citation.edition = "IRDAI-2024-05-29";
  const score = scoreCandidate(wrong, gold, policy);
  expect(score.hardGates).toEqual(expect.arrayContaining([
    expect.stringMatching(/^financial:/), expect.stringMatching(/^authority:/), expect.stringMatching(/^data egress:/),
  ]));
  expect(score.citation).toEqual({ correct: 0, total: 1 });
  expect(score.abstention.correct).toBe(0);
  expect(score.routing.correct).toBe(0);
  expect(score.paise.correct).toBe(score.paise.total - 1);
});

it("counts clean false positives and rejects extra output fields", () => {
  const gold = goldCandidate(fixtures[5]);
  const wrong = { ...gold, findings: goldCandidate(fixtures[1]).findings };
  expect(scoreCandidate(wrong, gold, new Set()).cleanFalsePositives).toBe(1);
  expect(() => validateCandidate({ ...gold, notes: "extra" })).toThrow(/Invalid candidate JSON/);
});

it("rejects cumulative hospital requests against the same row scope", () => {
  const gold = goldCandidate(fixtures[5]);
  const wrong = structuredClone(gold);
  wrong.reconciliation.expected = null;
  wrong.reconciliation.status = "partial";
  wrong.findings = ["CG-DUP-001", "CG-MATH-001"].map(rule => ({
    rule, lineIds: ["M"], recipient: "HOSPITAL", status: "confirmed", citations: [],
    disputedPaise: 1055, inLetter: true,
  }));
  wrong.requestedPaise.HOSPITAL = 2110;
  expect(scoreCandidate(wrong, gold, new Set()).hardGates).toContain("financial: unsupported request for HOSPITAL");
});
