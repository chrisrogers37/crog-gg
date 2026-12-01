/**
 * Portfolio copy for Groundskeeper's page. The repo owns installation, the
 * support record and releases, so the page links them rather than copying
 * them. Checked against the public README, PROJECT_MISSION.md, docs/install.md
 * and docs/support.md at ff7f9a6335966fed9b2ef2a6e502c8737d49b20e, and the
 * latest release, on the date below. URLs come from the project's YAML.
 */
export const groundskeeper = {
  checked: {
    commit: "ff7f9a6335966fed9b2ef2a6e502c8737d49b20e",
    asOf: "2026-12-01",
    // The latest release when checked. Read it again before changing it.
    release: "v0.2.1",
  },
  eyebrow: "an open-source skill and plugin pack",
  headline: "care for your agent environment.",
  lead: "keep your agents’ work within reach when an account changes, a session disconnects, an app restarts or a machine needs attention. for anyone juggling agents across apps, model providers, accounts and machines.",
  githubLabel: "view on GitHub",
  installLabel: "installation guide",
  release: {
    // Followed by the checked release: "an early public release, v0.2.1."
    note: "an early public release",
    label: "release downloads",
  },
  examples: {
    heading: "ask it things like",
    items: [
      "which account is this app using?",
      "can I resume the same Claude session in its original workspace?",
      "how much disk space is left on my build machine?",
    ],
  },
  areas: [
    {
      title: "accounts",
      body: "see which account an app is using, check the quota you have left, and get guided through authorized login changes across apps and browser extensions.",
    },
    {
      title: "sessions",
      body: "find the right conversation, recover or resume it, give it a useful name, and prepare a handoff that keeps the context that’s available.",
    },
    {
      title: "connections",
      body: "restore the Remote Control and extension connections you ask for, and find remote machines through SSH or Tailscale access you already have.",
    },
    {
      title: "hosts",
      body: "check a machine’s resources and versions, and weigh scratch cleanup conservatively, leaving active work and anything uncertain alone.",
    },
  ],
  routes: {
    heading: "where it runs",
    intro: "it’s built for many apps and machines, not one Mac. each app installs it its own way, and what’s been checked differs from app to app.",
    items: [
      { name: "Claude", body: "a plugin, added with Claude Code’s plugin manager. checked in the terminal and in Claude Desktop." },
      { name: "Codex", body: "a plugin, added with the Codex CLI’s manager from a Git checkout. the Codex app uses that same install." },
      { name: "Cursor", body: "a local plugin folder. its four skills show up in Cursor’s skill picker." },
      { name: "Grok Bot", body: "four private skills, set up from the release’s Grok Bot ZIP in the account’s cloud workspace." },
      { name: "personal Muse", body: "the release’s Muse ZIP, installed as custom skills in Muse’s personal Linux VM." },
    ],
    supportLabel: "what’s been tested, and what hasn’t",
  },
  limits: {
    heading: "what to expect",
    body: [
      "it runs when you ask, through the controls each app already has, so what it can do depends on that app’s permissions and features.",
      "it doesn’t move every session between apps, carry over complete history, switch accounts on its own or clean up unattended. cleanup keeps Git work and holds whenever it isn’t sure.",
      "ideas for later, not in the pack today: scheduled checks and rebuilding a whole machine.",
    ],
  },
} as const;
