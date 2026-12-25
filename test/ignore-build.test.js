const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SCRIPT = path.join(__dirname, "..", "netlify", "ignore-build.js");
const tempDirs = [];

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function makeRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ompu-ignore-"));
  tempDirs.push(dir);
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test");
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  return dir;
}

function commitChange(dir, files) {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "change");
  return git(dir, "rev-parse", "HEAD");
}

function runIgnore(cwd, env = {}) {
  return spawnSync(process.execPath, [SCRIPT], {
    cwd,
    env: { ...process.env, CACHED_COMMIT_REF: "", COMMIT_REF: "", ...env },
    encoding: "utf8",
  }).status;
}

function statusForChange(files) {
  const dir = makeRepo({ "README.md": "base\n" });
  const base = git(dir, "rev-parse", "HEAD");
  const head = commitChange(dir, files);
  return runIgnore(dir, { CACHED_COMMIT_REF: base, COMMIT_REF: head });
}

after(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("Netlify build ignore rule", () => {
  it("skips docs, tests and meta-only changes", () => {
    assert.equal(statusForChange({ "docs/agents/domain.md": "docs change\n" }), 0);
    assert.equal(statusForChange({ "test/server.test.js": "// test change\n" }), 0);
    assert.equal(
      statusForChange({
        "README.md": "readme change\n",
        "AGENTS.md": "agents change\n",
        "CHANGELOG.md": "changelog change\n",
        "spec.md": "spec change\n",
        ".gitignore": "ignored\n",
        ".no-mistakes.yaml": "no_ci: true\n",
      }),
      0
    );
  });

  it("builds when runtime paths change", () => {
    for (const file of [
      "server.js",
      "netlify/ignore-build.js",
      "public/style.css",
      "data/site.json",
      "package.json",
      "package-lock.json",
      "netlify.toml",
    ]) {
      assert.equal(statusForChange({ [file]: "changed\n" }), 1, file);
    }
  });

  it("builds when a change mixes runtime and non-runtime files", () => {
    assert.equal(statusForChange({ "README.md": "docs\n", "server.js": "runtime\n" }), 1);
  });

  it("builds when runtime paths have non-ASCII names", () => {
    assert.equal(statusForChange({ "public/images/ä.jpg": "img\n" }), 1);
    assert.equal(statusForChange({ "data/ä.json": "{}\n" }), 1);
  });

  it("builds when a runtime file is renamed away", () => {
    const dir = makeRepo({ "server.js": "base\n" });
    const base = git(dir, "rev-parse", "HEAD");
    fs.mkdirSync(path.join(dir, "docs"), { recursive: true });
    git(dir, "mv", "server.js", "docs/server.js");
    git(dir, "commit", "-q", "-m", "rename");
    const head = git(dir, "rev-parse", "HEAD");
    assert.equal(runIgnore(dir, { CACHED_COMMIT_REF: base, COMMIT_REF: head }), 1);
  });

  it("builds when refs are missing or invalid", () => {
    const dir = makeRepo({ "README.md": "base\n" });
    const head = commitChange(dir, { "docs/note.md": "docs\n" });
    const base = git(dir, "rev-parse", "HEAD~1");
    assert.equal(runIgnore(dir, { CACHED_COMMIT_REF: "", COMMIT_REF: head }), 1);
    assert.equal(runIgnore(dir, { CACHED_COMMIT_REF: base, COMMIT_REF: "" }), 1);
    assert.equal(runIgnore(dir, { CACHED_COMMIT_REF: "deadbeef", COMMIT_REF: head }), 1);
    assert.equal(runIgnore(dir, { CACHED_COMMIT_REF: base, COMMIT_REF: "not-a-ref" }), 1);
  });
});
