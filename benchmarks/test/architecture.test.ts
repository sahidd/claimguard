import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const catalog = "@claimguard/irdai-catalog";
const parser = "@claimguard/bill-parser";
const engine = "@claimguard/policy-engine";
const kit = "@claimguard/dispute-kit";
const domain = [catalog, parser, engine, kit];
// Only the judge sample module can bundle these exact synthetic data files.
const judgeSamples = [
  "01-room-boundary/bill.csv?raw",
  "04-optional-excluded/bill.json?raw",
  "11-overlapping-requests/bill.json?raw",
  "11-overlapping-requests/policy.json",
  "11-overlapping-requests/settlement.json?raw",
  "16-reverse-duplicates/bill.json?raw",
].map(path => "../../../benchmarks/fixtures/cases/" + path);
const sampleModule = resolve("apps/web/src/samples.ts");

const allowed: Record<string, string[]> = {
  "packages/irdai-catalog": [],
  "packages/bill-parser": [catalog],
  "packages/policy-engine": [catalog, parser],
  "packages/dispute-kit": [engine],
  "apps/web": [...domain, "react", "react-dom", "pdfjs-dist"],
  benchmarks: domain,
};

type Graph = Map<string, string[]>;
function acyclic(graph: Graph) {
  const active = new Set<string>(), done = new Set<string>();
  function visit(file: string) {
    if (active.has(file)) throw new Error("Dependency cycle at " + file);
    if (done.has(file)) return;
    active.add(file);
    for (const next of graph.get(file) ?? []) visit(next);
    active.delete(file);
    done.add(file);
  }
  graph.forEach((_, file) => visit(file));
}

function imports(file: string, source: string, external: string[], files: Set<string>) {
  const edges: string[] = [];
  function check(node?: ts.Node) {
    if (!node || !ts.isStringLiteralLike(node)) throw new Error("Nonliteral import in " + file);
    const name = node.text;
    if (external.includes(name) || (file === sampleModule && judgeSamples.includes(name))) return;
    if (name.startsWith(".")) {
      const target = resolve(dirname(file), name.replace(/\.js$/, ""));
      const local = [target, target + ".ts", target + ".tsx", join(target, "index.ts")].find(path => files.has(path));
      if (local) { edges.push(local); return; }
    }
    throw new Error("Disallowed import " + name + " in " + file);
  }
  function walk(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) check(node.moduleSpecifier);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) check(node.argument.literal);
    else if (ts.isExternalModuleReference(node)) check(node.expression);
    else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require"))) check(node.arguments[0]);
    ts.forEachChild(node, walk);
  }
  walk(ts.createSourceFile(file, source, ts.ScriptTarget.Latest));
  return edges;
}

it("enforces the architecture on manifests, public entry points and all src imports", () => {
  const manifestGraph: Graph = new Map();
  const manifest = (dir: string) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const runtime = (dir: string) => {
    const pkg = manifest(dir);
    return Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies });
  };
  expect(runtime(".")).toEqual([]);
  const dirs = ["packages", "apps"].flatMap(parent => readdirSync(parent).map(dir => parent + "/" + dir));
  expect([...dirs, "benchmarks"].sort()).toEqual(Object.keys(allowed).sort());
  for (const [dir, permitted] of Object.entries(allowed)) {
    const deps = runtime(dir);
    expect(deps.sort(), dir).toEqual([...permitted].sort());
    expect(manifest(dir).name).toBe("@claimguard/" + dir.split("/").at(-1));
    manifestGraph.set(manifest(dir).name, deps);
    const external = [...deps];
    if (dir === "apps/web") external.push("react-dom/client", "pdfjs-dist/build/pdf.worker.min.mjs?raw");
    if (dir === "benchmarks") external.push("ajv", "node:fs", "node:path", "node:url");
    const root = resolve(dir, "src");
    const files = new Set(readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter(name => /\.[cm]?[jt]sx?$/.test(name)).map(name => join(root, name)));
    const graph: Graph = new Map();
    for (const file of files) graph.set(file, imports(file, readFileSync(file, "utf8"), external, files));
    acyclic(graph);
  }
  acyclic(manifestGraph);
});

it("rejects cycles, type leaks, deep workspace paths and indirect imports", () => {
  const allowedSample = JSON.stringify(judgeSamples[0]);
  expect(imports(sampleModule, "import " + allowedSample, [], new Set())).toEqual([]);
  expect(() => imports(resolve("apps/web/src/App.tsx"), "import " + allowedSample, [], new Set())).toThrow(/import/);
  expect(() => imports(sampleModule, 'import "../../../benchmarks/src/index.js"', [], new Set())).toThrow(/import/);
  expect(() => acyclic(new Map([["a", ["b"]], ["b", ["a"]]]))).toThrow(/cycle/);
  for (const source of ['import type { X } from "react"', 'export * from "../web/src/App.js"',
    'import("node:fs")', 'require("pdfjs-dist")', 'type X = import("react").X', 'import(variable)',
    'import "@claimguard/irdai-catalog/src/types"']) {
    expect(() => imports("a.ts", source, [catalog], new Set())).toThrow(/import/);
  }
});
