// The branch's new tests should catch its change when run against main. Use
// main's original test list to identify additions, and its run's retained JSON
// plus assertion evidence to tell regressions from infrastructure problems.
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { attemptKey } from "./bite-assertions.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(process.env.OUT || join(HERE, "out"));

const strip = (text) => String(text ?? "").replace(/\u001b\[[0-9;]*m/g, "");
const oneLine = (text, length) => strip(text).split("\n").slice(0, 4).join(" ").replace(/\s+/g, " ").trim().slice(0, length);
const cell = (text) => String(text ?? "").replace(/\|/g, "\\|");
const identity = ({ titles }) => JSON.stringify(titles);

const readJson = async (name) => JSON.parse(await readFile(join(OUT, name), "utf8"));

function collect(suite, describes, tests) {
  if (!suite || typeof suite.title !== "string" || !Array.isArray(suite.specs) || !Array.isArray(suite.suites ?? [])) {
    throw new Error("invalid suite");
  }
  for (const spec of suite.specs) {
    if (typeof spec?.title !== "string" || !Array.isArray(spec.tests) || spec.tests.length === 0) {
      throw new Error("invalid test spec");
    }
    for (const test of spec.tests) {
      if (typeof test?.projectName !== "string" || !Array.isArray(test.results)) throw new Error("invalid test");
      tests.push({ group: describes.join(" › "), title: spec.title, project: test.projectName, titles: [...describes, spec.title], test });
    }
  }
  for (const child of suite.suites ?? []) {
    // JSON retains anonymous describe suites that titlePath() omits.
    collect(child, child?.title === "" ? describes : [...describes, child?.title], tests);
  }
}

async function readTests(name) {
  const json = await readJson(name);
  if (!Array.isArray(json?.errors) || !Array.isArray(json.suites)) throw new Error("invalid Playwright report");
  if (json.errors.length > 0) {
    throw new Error(`Playwright reported errors: ${json.errors.map((error) => oneLine(error.message ?? error, 300)).join(" / ")}`);
  }
  const tests = [];
  for (const file of json.suites) collect(file, [], tests);
  if (tests.length === 0) throw new Error("the report contains no tests");
  return tests;
}

function observe({ test, titles, project }, assertions) {
  const last = test.results.at(-1);
  if (test.results.some((result) => result?.status === "timedOut")) return "timedOut";
  if (test.results.some((result) => result?.status === "interrupted")) return "interrupted";
  const assertion = (result) => assertions.has(attemptKey(titles, project, result.retry));
  if (test.results.some((result) => result?.status === "failed" && !assertion(result))) return "run failure";
  if (!last || last.status === "skipped") return "skipped";
  if (last.status === "passed") return "passed";
  if (last.status === "failed" && test.expectedStatus === "passed" && test.results.every(assertion)) return "assertion failed";
  if (last.status === "failed" && test.expectedStatus === "failed") return "expected failure";
  return "run failure";
}

function message(test) {
  const failing = test.results.findLast((result) => result && !["passed", "skipped"].includes(result.status));
  return failing ? oneLine(failing.error?.message ?? failing.errors?.[0]?.message ?? failing.status, 260) : "";
}

let report = {};
try {
  report = await readJson("report.json");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const rows = [];
const problems = [];
let inMain = new Set();
try {
  const tests = await readTests("bite-main-list.json");
  if (tests.some(({ test }) => test.results.length > 0)) throw new Error("expected a test list");
  inMain = new Set(tests.map(identity));
} catch (error) {
  problems.push(`main's phone spec list is unavailable or invalid: ${oneLine(error, 260)}`);
}

let assertions = new Set();
try {
  const attempts = await readJson("bite-assertions.json");
  if (!Array.isArray(attempts) || attempts.some((key) => typeof key !== "string")) {
    throw new Error("invalid assertion evidence");
  }
  assertions = new Set(attempts);
} catch (error) {
  problems.push(`assertion evidence is unavailable or invalid: ${oneLine(error, 220)}`);
}

try {
  const tests = await readTests("bite.json");
  for (const entry of tests) {
    const { group, title, project, test } = entry;
    const isNew = !inMain.has(identity(entry));
    const observed = observe(entry, assertions);
    let verdict = observed;
    if (observed === "assertion failed") verdict = isNew ? "catches the change" : "failed, expected to pass";
    if (observed === "passed") verdict = isNew ? "passed on main" : "ok";
    rows.push({ group, title, project, expected: isNew ? "fail" : "pass", observed, verdict, message: message(test) });
  }
} catch (error) {
  problems.push(`the branch's phone spec run report is unavailable or invalid: ${oneLine(error, 260)}`);
}

const newRows = rows.filter((row) => row.expected === "fail");
const bitten = newRows.filter((row) => row.observed === "assertion failed").length;
if (!rows.some((row) => ["passed", "assertion failed", "expected failure"].includes(row.observed))) {
  problems.push("the spec executed no cases to completion");
}
if (rows.some((row) => ["timedOut", "interrupted", "run failure"].includes(row.observed))) {
  problems.push("the run had timeouts, interruptions, or failures outside test assertions");
}
if (newRows.length > 0 && bitten === 0) {
  problems.push(`none of the ${newRows.length} tests the branch adds failed a test-body assertion on main`);
}

const pass = problems.length === 0;
const counts = Object.fromEntries(
  ["passed", "assertion failed", "expected failure", "skipped", "timedOut", "interrupted", "run failure"]
    .map((state) => [state, rows.filter((row) => row.observed === state).length]),
);
const lines = [
  "",
  "## Phone spec run against main",
  "",
  `${rows.length} tests across ${new Set(rows.map((row) => row.project)).size} projects: ${Object.entries(counts).map(([state, count]) => `${count} ${state}`).join(", ")}.`,
  `Gate: ${pass ? "PASS" : "FAIL"}. ${bitten} of ${newRows.length} new cases failed a test-body assertion on main.`,
  ...problems.map((problem) => `- ${problem}`),
  "",
  "| group | test | project | expected on main | observed | verdict | message |",
  "|---|---|---|---|---|---|---|",
  ...rows.map((row) => `| ${cell(row.group)} | ${cell(row.title)} | ${cell(row.project)} | ${row.expected} | ${row.observed} | ${row.verdict} | ${cell(row.message)} |`),
  "",
];

report.bite = { counts, rows, problems, pass };
report.gates = [...(report.gates ?? []), {
  name: "the phone spec catches the branch's change",
  pass,
  detail: pass ? `${bitten} of ${newRows.length} new cases failed a test-body assertion on main` : problems.join(" / "),
}];
await writeFile(join(OUT, "report.json"), JSON.stringify(report, null, 2));
await appendFile(join(OUT, "report.md"), lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, lines.join("\n"));
console.log(lines.join("\n"));
process.exitCode = pass ? 0 : 1;
