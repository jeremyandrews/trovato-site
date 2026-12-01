// The production check's cleanup: it stops the stack before it deletes the env
// file that `docker compose down` reads, and a failed `down` fails the script.
//
// A fake `docker` on PATH records whether the env file still existed when it
// was called, then exits with FAKE_DOCKER_EXIT. `--stop-only` runs only the
// cleanup, so no real container is touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "..", "check-production.sh");

function run(dockerExit) {
  const dir = mkdtempSync(join(tmpdir(), "check-production-"));
  const log = join(dir, "docker.log");
  writeFileSync(
    join(dir, "docker"),
    `#!/usr/bin/env bash
env_file=""
prev=""
for a in "$@"; do
  if [[ "$prev" == "--env-file" ]]; then env_file="$a"; fi
  prev="$a"
done
if [[ -f "$env_file" ]]; then state=present; else state=missing; fi
echo "$* | env_file=$state | path=$env_file" >> "${log}"
echo "fake docker says no" >&2
exit ${dockerExit}
`,
  );
  chmodSync(join(dir, "docker"), 0o755);
  try {
    const r = spawnSync("bash", [script, "--stop-only"], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      encoding: "utf8",
    });
    const calls = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
    return { status: r.status, stderr: r.stderr, calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("down runs while the env file still exists, and the file is removed after", () => {
  const { status, calls } = run(0);
  assert.equal(status, 0);
  assert.equal(calls.length, 1, `one docker call, got ${calls.length}`);
  assert.match(calls[0], /compose -p trovato-site-production-check /);
  assert.match(calls[0], / down -v --remove-orphans /);
  assert.match(calls[0], /env_file=present/);
  const path = calls[0].match(/path=(.*)$/)[1];
  assert.ok(!existsSync(path), "the env file is deleted after the stack is down");
});

test("a failed down fails the script and says so", () => {
  const { status, stderr, calls } = run(1);
  assert.equal(calls.length, 1);
  assert.notEqual(status, 0);
  assert.match(stderr, /could not stop the trovato-site-production-check stack/);
  assert.match(stderr, /fake docker says no/);
});
