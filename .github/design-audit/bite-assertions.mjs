// Playwright's JSON reporter omits expect and hook steps. Keep a separate
// record of failed attempts whose errors came from test-body assertions.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export const attemptKey = (titles, project, retry) => JSON.stringify([titles, project, retry]);

function assertionMessages(steps) {
  const messages = [];
  for (const step of steps) {
    if (step.category === "expect") {
      // Tool errors inside expect can also fail an expect step. A matcher
      // rejection includes its formatted expect expression and expected value.
      const message = step.error?.message;
      const plain = message?.replace(/\u001b\[[0-9;]*m/g, "") ?? "";
      if (/^(?:Error: )?expect\(.*\)\.[^\n]+/m.test(plain) && /^Expected(?: [^:\n]+)?:/m.test(plain)) {
        messages.push(message);
      }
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
      // Skip the root, project and file suites, retaining every describe title.
      this.attempts.push(attemptKey(test.titlePath().slice(3), test.parent.project().name, result.retry));
    }
  }

  async onEnd() {
    await writeFile(join(process.env.OUT, "bite-assertions.json"), JSON.stringify(this.attempts));
  }
}
