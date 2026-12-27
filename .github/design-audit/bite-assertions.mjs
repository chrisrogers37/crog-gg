// Playwright's JSON reporter omits expect and hook steps. Keep a separate
// record of failed attempts whose errors came from test-body assertions.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export const attemptKey = (titles, project, retry) => {
  const describes = titles.slice(0, -1).filter(Boolean);
  return JSON.stringify([[...describes, titles.at(-1)], project, retry]);
};

function isMatcherRejection(message) {
  const plain = message?.replace(/\u001b\[[0-9;]*m/g, "") ?? "";
  const matcher = /^(?:Error: )?expect\(.*\)\.[^\n]+/m;
  const expectedValue = /^Expected(?: [a-z]+)?:/m;
  const equalityDiff = /^- Expected(?: [a-z]+)?(?: +- +\d+)?\n\+ Received(?: [a-z]+)?(?: +\+ +\d+)?$/m;
  return matcher.test(plain)
    && !/^Matcher error:/m.test(plain)
    && (expectedValue.test(plain) || equalityDiff.test(plain));
}

function assertionMessages(steps) {
  const messages = [];
  for (const step of steps) {
    if (step.category === "expect") {
      // Expect steps can also reject invalid matcher arguments or browser
      // operations. Keep only a formatted mismatch from the matcher.
      const message = step.error?.message;
      if (isMatcherRejection(message)) messages.push(message);
    } else if (step.category === "test.step") {
      messages.push(...assertionMessages(step.steps));
    }
  }
  return messages;
}

export default class BiteAssertions {
  attempts = [];

  onTestEnd(test, result) {
    if (result.status !== "failed" || result.errors.length === 0) return;
    const messages = assertionMessages(result.steps);
    if (result.errors.every(({ message }) => messages.includes(message))) {
      // Skip the root, project and file suites, retaining the named describe suites.
      this.attempts.push(attemptKey(test.titlePath().slice(3), test.parent.project().name, result.retry));
    }
  }

  async onEnd() {
    await writeFile(join(process.env.OUT, "bite-assertions.json"), JSON.stringify(this.attempts));
  }
}
