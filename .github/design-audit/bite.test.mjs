import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import BiteAssertions, { attemptKey } from "./bite-assertions.mjs";

const script = fileURLToPath(new URL("./bite.mjs", import.meta.url));
const assertionError = { message: "Error: custom message\n\nexpect(received).toBe(expected)\n\nExpected: 2\nReceived: 1" };
const expectStep = { category: "expect", error: assertionError, steps: [] };

const entry = (title, status) => ({
  title,
  tests: [{
    projectName: "chromium",
    expectedStatus: "passed",
    results: status ? [{ status, retry: 0 }] : [],
  }],
});
const report = (...specs) => ({ errors: [], suites: [{ title: "phone.spec.ts", specs }] });
const baseline = report(entry("existing"));
const assertionKey = attemptKey(["new"], "chromium", 0);
const nested = (...suites) => ({
  errors: [],
  suites: [{ title: "phone.spec.ts", specs: [], suites: [{ title: "outer", specs: [], suites }] }],
});
const original = { title: "existing", specs: [entry("same title", "passed"), entry("known skip", "skipped")] };
const added = { title: "added", specs: [entry("same title", "failed")] };
const anonymous = (...specs) => ({ title: "", specs });

const cases = [
  ["new assertion caught", baseline, report(entry("new", "failed")), [assertionKey], true],
  [
    "nested additions with the same title and an existing skip",
    nested({ title: "existing", specs: [entry("same title"), entry("known skip")] }),
    nested(original, added),
    [attemptKey(["outer", "added", "same title"], "chromium", 0)],
    true,
  ],
  [
    "new assertion inside an anonymous describe",
    nested(anonymous(entry("existing"))),
    nested(anonymous(entry("existing", "passed"), entry("new", "failed"))),
    [attemptKey(["outer", "new"], "chromium", 0)],
    true,
  ],
  [
    "anonymous describe does not change an existing test's identity",
    nested(anonymous(entry("existing"))),
    nested({ title: "", suites: [anonymous(entry("existing", "passed"))], specs: [] }),
    [],
    true,
  ],
  ["existing case completed", baseline, report(entry("existing", "passed")), [], true],
  ["new test passed", baseline, report(entry("new", "passed")), [], false],
  ["new test timed out", baseline, report(entry("new", "timedOut")), [assertionKey], false],
  ["new test interrupted", baseline, report(entry("new", "interrupted")), [assertionKey], false],
  ["new test failed in setup", baseline, report(entry("new", "failed")), [], false],
  ["navigation failed", baseline, report(entry("new", "failed")), [], false],
  ["existing test skipped", baseline, report(entry("existing", "skipped")), [], false],
  ["assertion and infrastructure failure", baseline, report(entry("new", "failed"), entry("existing", "timedOut")), [assertionKey], false],
  ["main list missing", undefined, report(entry("new", "failed")), [assertionKey], false],
  ["main list malformed", { suites: [] }, report(entry("new", "failed")), [assertionKey], false],
  ["run report supplied as main list", report(entry("existing", "passed")), report(entry("new", "failed")), [assertionKey], false],
  ["main list has no tests", report(), report(entry("new", "failed")), [assertionKey], false],
  ["branch run missing", baseline, undefined, [assertionKey], false],
  ["assertion evidence missing", baseline, report(entry("new", "failed")), undefined, false],
];
for (const [name, list, run, assertions, pass] of cases) {
  test(name, async () => {
    const out = await mkdtemp(join(tmpdir(), "crog-bite-"));
    try {
      const files = {
        "bite-main-list.json": list,
        "bite.json": run,
        "bite-assertions.json": assertions,
        "report.json": { gates: [{ name: "existing gate", pass: true }] },
      };
      await Promise.all(Object.entries(files).map(async ([file, value]) => {
        if (value !== undefined) await writeFile(join(out, file), JSON.stringify(value));
      }));
      const result = spawnSync(process.execPath, [script], {
        env: { ...process.env, OUT: out, GITHUB_STEP_SUMMARY: join(out, "summary.md") },
        encoding: "utf8",
      });
      assert.equal(result.status, pass ? 0 : 1, result.stderr + result.stdout);
      const retained = JSON.parse(await readFile(join(out, "report.json"), "utf8"));
      assert.equal(retained.bite.pass, pass);
      assert.equal(retained.gates[0].name, "existing gate");
      if (run) assert.deepEqual(JSON.parse(await readFile(join(out, "bite.json"), "utf8")), run);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
}

test("reports only matcher rejections from the body of a test", () => {
  const reporter = new BiteAssertions();
  const example = {
    titlePath: () => ["", "chromium", "phone.spec.ts", "new"],
    parent: { project: () => ({ name: "chromium" }) },
  };
  const navigationError = { message: "Error: page.goto: net::ERR_CONNECTION_REFUSED" };
  const result = { status: "failed", retry: 0, errors: [assertionError] };

  reporter.onTestEnd(example, { ...result, steps: [{ category: "hook", steps: [expectStep] }] });
  reporter.onTestEnd(example, { ...result, errors: [navigationError], steps: [{ ...expectStep, error: navigationError }] });
  reporter.onTestEnd(example, { ...result, errors: [assertionError, navigationError], steps: [expectStep] });
  assert.deepEqual(reporter.attempts, []);
  reporter.onTestEnd(example, { ...result, steps: [{ category: "test.step", steps: [expectStep] }] });
  assert.deepEqual(reporter.attempts, [assertionKey]);
});


const matcherCases = [
  [
    "argument misuse",
    'TypeError: expect(received).toBeCloseTo(expected)\n\nMatcher error: expected value must be a number\n\nExpected has type:  string\nExpected has value: "2"',
    false,
  ],
  [
    "argument misuse under an Error wrapper",
    'Error: invalid matcher\n\nexpect(received).toBeCloseTo(expected)\n\nMatcher error: expected value must be a number\n\nExpected has type:  string',
    false,
  ],
  [
    "array mismatch",
    'Error: found a miss\n\nexpect(received).toEqual(expected) // deep equality\n\n- Expected  - 1\n+ Received  + 3\n\n- Array []\n+ Array [\n+   "miss",\n+ ]',
    true,
  ],
  [
    "object mismatch",
    'Error: expect(received).toEqual(expected) // deep equality\n\n- Expected  - 1\n+ Received  + 1\n\n  Object {\n-   "padding": 8,\n+   "padding": 16,\n  }',
    true,
  ],
  [
    "locator mismatch",
    "Error: expect(locator).toBeVisible() failed\n\nLocator: getByText('Missing')\nExpected: visible\nTimeout: 100ms\nError: element(s) not found",
    true,
  ],
];

for (const [name, message, asserted] of matcherCases) {
  test(`classifies ${name}`, () => {
    const reporter = new BiteAssertions();
    const example = {
      titlePath: () => ["", "chromium", "phone.spec.ts", "outer", "", "new"],
      parent: { project: () => ({ name: "chromium" }) },
    };
    const error = { message };
    reporter.onTestEnd(example, {
      status: "failed",
      retry: 0,
      errors: [error],
      steps: [{ category: "expect", error, steps: [] }],
    });
    assert.deepEqual(reporter.attempts, asserted ? [attemptKey(["outer", "new"], "chromium", 0)] : []);
  });
}
