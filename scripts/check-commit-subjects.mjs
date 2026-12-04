import { execFileSync } from "node:child_process";

const [base, head] = process.argv.slice(2);
if (![base, head].every((revision) => /^[0-9a-f]{40}$/.test(revision ?? ""))) {
  throw new Error("Pass the 40-character base and head commit IDs.");
}

const subjects = execFileSync("git", ["log", "--format=%s", "-z", `${base}..${head}`], {
  encoding: "utf8"
}).split("\0").filter(Boolean);
const invalid = subjects.filter((subject) => !/^[a-z][a-z0-9-]*(?:\([^()]+\))?!?: \S/.test(subject));

if (invalid.length > 0) {
  console.error("Commit subjects must use Conventional Commits, for example: fix(reader): restore progress.");
  for (const subject of invalid) console.error(JSON.stringify(subject));
  process.exitCode = 1;
}
