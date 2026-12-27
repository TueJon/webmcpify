<h1 align="center">webmcpify, the WebMCP agent skill</h1>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/readme/banner-dark.svg">
    <img alt="An AI agent calls the functions search_products, add_to_cart and track_order that a web app offers." src="assets/readme/banner-light.svg" width="100%">
  </picture>
</p>

[WebMCP](https://webmachinelearning.github.io/webmcp/) lets a web page offer functions, called
tools, to the AI agent in the visitor's browser. The agent calls `add_task({ name: "Buy milk" })`
instead of looking for the right field and button.

**webmcpify** is a skill for your coding agent that adds such tools to a web app you already have.
It proposes a short list, builds the tools you approve on the code your interface already uses,
and calls each one in a real Chrome.

```sh
npx skills add TueJon/webmcpify     # Claude Code, Codex, Cursor, opencode, Copilot and others
```

Then type `/webmcpify` in your app's repository, or say "add WebMCP to this app".

> [!IMPORTANT]
> **WebMCP is early.** As of 26 December 2026 it runs in Chrome and Edge as an origin trial, Chrome
> plans to ship it in version 162 (February 2027), Mozilla is in favour, WebKit is against. Hardly any
> agent uses it yet: Chrome counts tools on 0.96 % of page loads and a call on 0.000005 %.
> [Details and sources](skills/webmcpify/references/browsers.md)

## What happens

1. **Look.** The agent reads how your app starts, what it can do and who may do what.
2. **Propose.** You get a table of a few tools: what each does, what it changes, which code it uses.
   Nothing is built before you agree. Tools that change data on your server you approve one by one.
3. **Build.** Forms get a few attributes. Everything else is registered in JavaScript and calls
   the functions your buttons call.
4. **Check.** A script calls every tool in Chrome and looks at the page afterwards. It needs Node 22
   and Chrome, and installs nothing.
5. **Report.** `WEBMCP.md` in your repository lists the tools, your approvals, what was checked
   when and in which Chrome, and what was left out.

`/webmcpify plan` stops after step 2. `/webmcpify check` runs the checks again.

## What it leaves in your app

From a [real run](examples/README.md) on a small React app:

```js
{
  name: 'add_task',
  naturalLanguageProperties: {
    description: 'Adds a new task to the to-do list. The name must not be empty.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', /* … */ } }, required: ['name'] },
    outputSchema: {},
    annotations: { effectHint: 'modifies', outputTrustHint: 'untrusted' },
  },
  execute({ name }) {
    const trimmed = taskName(name);
    flushSync(() => app.current.addTask(trimmed));   // the function the form calls
    return { task: app.current.tasks.at(-1) };
  },
}
```

```
Chrome/162.0.8240.0, window.toolManager, 2026-12-26
✓ show_tasks  /  400 ms
✓ add_task  /  305 ms
✓ set_task_completed  /  352 ms
✓ rename_task  /  248 ms
4 tools checked
```

- Your tools are written in the shape of the current draft (`window.toolManager`).
- One [small file](skills/webmcpify/templates/webmcpify.ts) translates them for today's Chrome, checks
  the input and does nothing in browsers without WebMCP. Once all browsers you care about have the
  final API, you can register the tools directly and delete it.
- No package is added to your app.

## What it will not do

- Build tools for login, sign-up, payment, billing or permissions, or tools that return credentials.
- Delete something for good without a person pressing the button.
- Bypass your server. Tools call what your interface calls, with the same checks. Your server
  has to refuse what a user may not do, as before.
- Refactor, add packages, or touch files with uncommitted changes.

These are instructions to a coding agent, not a sandbox. Read the diff before you ship it.

## Is it worth it today?

If your app has actions people repeat, probably: the change is small and does not affect other
visitors. If you hope for traffic, no. Visitors only have the tools once Chrome ships WebMCP, or if you
send an [origin trial token](https://developer.chrome.com/origintrials/#/register_trial/4163014905550602241).

## Other ways to install

| | |
|---|---|
| Claude Code plugin | `/plugin marketplace add TueJon/webmcpify`, then `/plugin install webmcpify@webmcpify` |
| By hand | Copy [`skills/webmcpify/`](skills/webmcpify/) to your agent's skills directory |

Coming from 0.7? [What changes](skills/webmcpify/references/patterns.md#coming-from-version-07-or-older).

## In this repository

| | |
|---|---|
| [`skills/webmcpify/`](skills/webmcpify/) | The skill: [instructions](skills/webmcpify/SKILL.md), [patterns](skills/webmcpify/references/patterns.md), [checking](skills/webmcpify/references/checking.md), [browsers](skills/webmcpify/references/browsers.md), the runtime and the check script |
| [`examples/`](examples/README.md) | Two complete runs as patches |
| [`CHANGELOG.md`](CHANGELOG.md) | What changed |

Tests: `npm ci && npm run check`. With `CHROME_NEXT=/path/to/chrome-162` they also cover the current draft.

Related: [the draft](https://github.com/webmachinelearning/webmcp),
[Google's WebMCP tools and evals](https://github.com/GoogleChromeLabs/webmcp-tools),
[webmcpify.at](https://webmcpify.at)

[MIT](LICENSE), © Jonas Tüchler
