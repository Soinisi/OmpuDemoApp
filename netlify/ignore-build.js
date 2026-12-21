const { execFileSync } = require("child_process");

const RUNTIME_PATHS = [
  "server.js",
  "netlify/",
  "public/",
  "data/",
  "package.json",
  "package-lock.json",
  "netlify.toml",
];

function isRuntimeFile(file) {
  return RUNTIME_PATHS.some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p));
}

function shouldSkipBuild(baseRef, headRef) {
  if (!baseRef || !headRef) return false;
  try {
    const output = execFileSync("git", ["diff", "--no-renames", "-z", "--name-only", baseRef, headRef], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const files = output.split("\0").filter(Boolean);
    return files.length > 0 && files.every((f) => !isRuntimeFile(f));
  } catch {
    return false;
  }
}

if (require.main === module) {
  const skip = shouldSkipBuild(process.env.CACHED_COMMIT_REF, process.env.COMMIT_REF);
  process.exit(skip ? 0 : 1);
}

module.exports = { isRuntimeFile, shouldSkipBuild, RUNTIME_PATHS };
