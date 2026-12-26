# webmcpify, for agents in this repository

This repository is an agent skill. If a user asked you to add WebMCP to a project, read
[`skills/webmcpify/SKILL.md`](skills/webmcpify/SKILL.md) and work in **that** project, not here.

## When you change the skill

- **Keep it small.** Version 0.8 removed about 80 % because it cost users time and
  changed no result. Before adding a rule, show the run in which its absence did harm.
- **Try it on an app** you did not write, with an agent that only has the skill. Reports of what worked
  belong in the pull request, with date, commit and Chrome version.
- `templates/webmcpify.ts` is the source, `webmcpify.js` is built: `npm run build`.
  Neither may need a package. The MIT header stays, because the file is copied into other projects.
- All manifests carry the same version and description: `package.json`, `skill.json`,
  `.claude-plugin/`, `.cursor-plugin/`, `gemini-extension.json`. The runtime header names the version too.
- `npm run check` runs types and tests, including a real Chrome. Set `CHROME_NEXT` to Chrome 162 or
  newer to cover the current draft as well. CI covers only the installed Chrome.
- WebMCP changes often. `references/browsers.md` carries a date: check the
  [draft](https://webmachinelearning.github.io/webmcp/), [Chrome's update log](https://developer.chrome.com/docs/ai/webmcp/updates)
  and Chromium's `third_party/blink/renderer/core/script_tools/*.idl` before you change it.
  Draft and Chromium differ at times. Then support both and say so.

Two things matter for being found:

- The phrase "WebMCP agent skill" stays in the `description` of `SKILL.md`, in the manifests and in the
  `<h1>` of the README. `webmcpify` alone matches neither "webmcp" nor "agent skill" in a search.
- The front matter of `SKILL.md` is plain YAML: no `: ` inside the description.
