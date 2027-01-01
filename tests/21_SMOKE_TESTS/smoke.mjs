// Build smoke test: vite build, serve dist/ on loopback, assert the page loads.
// Stdlib only. Run with `npm test` after `npm install`.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

/* fileURLToPath, not .pathname: the workspace folder name has a space. */
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const fail = (msg) => {
  console.error(`SMOKE FAIL: ${msg}`);
  process.exit(1);
};

console.log("$ vite build");
try {
  execFileSync("npx", ["vite", "build"], { cwd: ROOT, stdio: "pipe" });
} catch (e) {
  fail(`vite build failed:\n${(e.stdout || "")}${(e.stderr || "")}`);
}

const htmlPath = join(ROOT, "dist", "index.html");
if (!existsSync(htmlPath)) fail("dist/index.html was not produced");
const html = readFileSync(htmlPath, "utf8");
if (!html.includes("<title>AIYO Property</title>")) fail("page title missing from dist/index.html");
const assets = [...html.matchAll(/\/assets\/[a-z0-9_.-]+\.(js|css)/gi)].map((m) => m[0]);
if (!assets.length) fail("no /assets/*.js|css references in dist/index.html");

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  const file = join(ROOT, "dist", path === "/" ? "index.html" : path.slice(1));
  try {
    const body = readFileSync(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("missing");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;
try {
  for (const target of ["/", ...assets]) {
    const res = await fetch(base + target);
    if (res.status !== 200) fail(`${target} answered ${res.status}`);
    const body = await res.text();
    if (!body.length) fail(`${target} answered empty`);
    if (target === "/" && !body.includes("<title>AIYO Property</title>")) fail("served page lost its title");
    console.log(`ok ${target} (${body.length} bytes)`);
  }
} finally {
  server.close();
}
console.log("SMOKE PASS");
