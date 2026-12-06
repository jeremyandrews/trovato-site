// scripts/install-site.sh against a small stand-in for the kernel's installer,
// one state machine per test. The script is run for real, with sh and curl, so
// what is tested is what run.sh, check-production.sh and deploy/k3s/lib.sh run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const SCRIPT = new URL("../install-site.sh", import.meta.url).pathname;

const FORM = '<form><input type="hidden" name="_token" value="tok">' +
  '<input type="hidden" name="_form_build_id" value="build"></form>';

// An installer whose answers come from `routes`, a function of the method, the
// path and the state, which it may change. Every request is recorded.
async function installer(routes, state) {
  const seen = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push(`${req.method} ${req.url}`);
      const [status, location, html] = routes(req.method, req.url, state, body);
      res.writeHead(status, location ? { location } : { "content-type": "text/html" });
      res.end(html ?? "");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, seen, base: `http://127.0.0.1:${server.address().port}` };
}

function run(base) {
  return new Promise((resolve) => {
    const child = spawn("sh", [SCRIPT, base, "admin", "a@example.com", "a-long-password", "Trovato", "Slogan"]);
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ code, out }));
  });
}

// The kernel's rules (routes/install.rs): /install/admin serves its form until
// an administrator exists, then sends the visitor to /install/site; the site
// form needs an administrator first; once installed both send to /.
function kernel({ siteForm = () => [200, null, FORM], refuse = false } = {}) {
  return (method, url, s, body) => {
    if (url === "/install/admin") {
      if (s.installed) return [303, "/"];
      if (s.admin) return [303, "/install/site"];
      if (method === "POST") {
        if (refuse || !body.includes("_token=tok") || !body.includes("_form_build_id=build")) return [200, null, FORM];
        s.admin = true;
        return [303, "/install/site"];
      }
      return [200, null, FORM];
    }
    if (url === "/install/site") {
      if (s.installed) return [303, "/"];
      if (!s.admin) return [303, "/install/admin"];
      if (method === "POST") {
        if (!body.includes("_token=tok")) return [200, null, FORM];
        s.installed = true;
        return [303, "/install/complete"];
      }
      return siteForm(s);
    }
    return [404];
  };
}

test("a fresh site is installed, each form posted once with its token", async () => {
  const state = {};
  const { server, seen, base } = await installer(kernel(), state);
  const { code, out } = await run(base);
  server.close();
  assert.equal(code, 0, out);
  assert.deepEqual(state, { admin: true, installed: true });
  assert.equal(seen.filter((r) => r.startsWith("POST")).length, 2, seen.join("\n"));
});

test("an installed site is left alone", async () => {
  const state = { admin: true, installed: true };
  const { server, seen, base } = await installer(kernel(), state);
  const { code, out } = await run(base);
  server.close();
  assert.equal(code, 0, out);
  assert.equal(seen.filter((r) => r.startsWith("POST")).length, 0, seen.join("\n"));
});

test("a rerun after the administrator step completes the site step", async () => {
  const state = { admin: true };
  const { server, base } = await installer(kernel(), state);
  const { code, out } = await run(base);
  server.close();
  assert.equal(code, 0, out);
  assert.equal(state.installed, true);
});

test("a site form that answers 500 is a failure, not a step already done", async () => {
  const state = { admin: true };
  const { server, base } = await installer(kernel({ siteForm: () => [500, null, "error"] }), state);
  const { code, out } = await run(base);
  server.close();
  assert.notEqual(code, 0, out);
  assert.match(out, /\/install\/site could not be read: failed 500/);
});

test("a rate-limited site form is a failure too", async () => {
  const state = {};
  const { server, base } = await installer(kernel({ siteForm: () => [429, null, "slow down"] }), state);
  const { code, out } = await run(base);
  server.close();
  assert.notEqual(code, 0, out);
});

test("a refused administrator form fails the install", async () => {
  const state = {};
  const { server, base } = await installer(kernel({ refuse: true }), state);
  const { code, out } = await run(base);
  server.close();
  assert.notEqual(code, 0, out);
  assert.match(out, /refused \/install\/admin/);
});

test("an installer that keeps pointing at itself is not an installed site", async () => {
  // Both forms redirect, but only to each other: nothing was ever installed.
  const routes = (method, url) =>
    url === "/install/admin" ? [303, "/install/site"] : [303, "/install/admin"];
  const { server, base } = await installer(routes, {});
  const { code, out } = await run(base);
  server.close();
  assert.notEqual(code, 0, out);
  assert.match(out, /not installed/);
});
