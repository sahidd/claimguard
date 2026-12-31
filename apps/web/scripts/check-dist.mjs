import { readdir, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { extname, join, resolve } from "node:path";
import ts from "typescript";

const root = fileURLToPath(new URL("../dist/", import.meta.url));
const fail = message => { throw new Error(message); };
const absolute = value => /^(?:[a-z][a-z0-9+.-]*:|\/|\\)/i.test(value);

async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory()
    ? files(join(dir, entry.name)) : [join(dir, entry.name)]))).flat();
}

function literal(node) {
  return node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : "";
}

function checkScript(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  function visit(node) {
    const value = literal(node);
    if (/^(?:\/assets\/|\/src\/)/i.test(value)) fail(file + " has an absolute asset path: " + value);
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const name = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : node.expression.getText(source);
      const args = node.arguments ?? [];
      const target = literal(args[name === "open" && /^(?:GET|POST|HEAD|PUT)$/i.test(literal(args[0])) ? 1 : 0]);
      const load = ["import", "fetch", "importScripts", "Worker", "SharedWorker", "EventSource", "WebSocket", "URL"].includes(name) ||
        name === "open" && /^(?:GET|POST|HEAD|PUT)$/i.test(literal(args[0]));
      if (load && /^https?:|^\/\//i.test(target)) fail(file + " loads a remote resource: " + target);
      if (load && /^\/(?!\/)/.test(target)) fail(file + " loads a non-relative resource: " + target);
    }
    if (ts.isImportDeclaration(node) && absolute(literal(node.moduleSpecifier))) fail(file + " has a non-relative module import.");
    if (ts.isBinaryExpression(node) && ts.isPropertyAccessExpression(node.left) &&
        ["workerSrc", "rendererSrc", "src", "href"].includes(node.left.name.text) &&
        /^(?:https?:|\/|\\)/i.test(literal(node.right))) fail(file + " assigns a non-relative resource.");
    ts.forEachChild(node, visit);
  }
  visit(source);
}

const entries = await files(root);
const html = await readFile(join(root, "index.html"), "utf8");
if (!/<meta\s+http-equiv="Content-Security-Policy"[^>]*\bconnect-src 'none'/.test(html)) fail("Missing connect-src 'none' CSP.");
let assets = 0;
for (const tag of html.matchAll(/<(?:script|link|iframe|img|source|video|audio|embed|object)\b[^>]*>/gi)) {
  if (/\bsrcset\s*=/i.test(tag[0])) fail("Unexpected srcset in production HTML.");
  for (const attr of tag[0].matchAll(/\s(?:src|href|poster|data)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) {
    const path = attr[1] ?? attr[2] ?? attr[3];
    if (absolute(path) || !path.startsWith("./")) fail("Non-relative HTML asset: " + path);
    const target = resolve(root, path);
    if (!entries.includes(target) || !(await stat(target)).isFile()) fail("Missing HTML asset: " + path);
    assets++;
  }
}
if (assets < 2) fail("Expected the relative application script and stylesheet.");

for (const file of entries) {
  const ext = extname(file);
  if (ext === ".css") {
    const css = await readFile(file, "utf8");
    for (const match of css.matchAll(/(?:url\(\s*|@import\s+)["']?([^"')\s;]+)/gi)) {
      if (absolute(match[1])) fail(file + " contains a non-relative CSS resource: " + match[1]);
    }
  } else if (ext === ".js" || ext === ".mjs") {
    const js = await readFile(file, "utf8");
    checkScript(js, file);
    if (/(?:pdf(?:\.worker|js-dist)|pdfjs)[^"'\s]{0,120}(?:cdn\.jsdelivr|cdnjs|unpkg)|(?:cdn\.jsdelivr|cdnjs|unpkg)[^"'\s]{0,160}(?:pdfjs|pdf\.worker)/i.test(js)) {
      fail(file + " references a CDN for PDF.js.");
    }
  }
}
console.log("Dist check passed. Relative HTML assets, no static external resource loads, no CDN PDF worker, and connect-src 'none'.");
