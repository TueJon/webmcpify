---
name: webmcpify
description: WebMCP agent skill that adds WebMCP tools to an existing web app, so AI agents in the browser can call its functions instead of clicking through it. Proposes a short list of tools, builds the approved ones on the code the interface already uses, and calls each one in a real Chrome. Use for "webmcpify", "add WebMCP", "make this site agent-ready" or "expose app actions to browser agents".
argument-hint: "[plan|check] [what to cover]"
license: MIT
---

# webmcpify

WebMCP lets a page register JavaScript functions as tools for the AI agent in the
user's browser. You add such tools to the app in this repository, in five steps:

**look → propose → (the user approves) → build → check → report**

| Argument | Do |
|---|---|
| none | All steps. If `WEBMCP.md` exists, continue from it. |
| `plan` | Look and propose. Change no code. |
| `check` | Run the existing checks and repair what fails. |

Anything else the user says narrows the scope.

This skill is for web pages the user controls. For a backend MCP server or for
automating somebody else's site, say that it is the wrong tool and stop.

## Rules

1. **Only what the interface can already do.** A tool calls the same functions,
   endpoints and validation as the button or form it stands for. No new endpoints,
   no skipped checks, no secrets in tools. The server stays the only protection:
   every tool can be called with the user's session, at any time, with any input.
2. **Nothing unapproved.** Write code only for tools the user approved. Tools that
   change data on a server are approved one by one, not in bulk.
3. **Never build tools for** login, passwords, sign-up, payment, billing,
   permissions, or anything that returns a credential. A tool may delete something
   only if the app can restore it, or if a person has to press the app's own button
   and confirm. Otherwise leave deleting out.
4. **Say what is true.** `effectHint: 'none'` only if nothing changes, not even the
   view. Text from users or third parties makes a result `untrusted`. The
   description says exactly what the call does.
5. **Leave the rest alone.** No refactoring, no new dependencies, no edits to files
   that had uncommitted changes. Commit only if the user asks for it.
6. **Checked means called.** A tool counts as checked after a real browser called
   it and you saw the effect in the page. Never bend a check to make it pass.

## 1. Look

Find out how the app starts, where its pages and actions are, how one logs in, and
which files are already modified (`git status`). In a large app read the routes
first and go through one area at a time.

The address must be `https://` or `localhost`. Elsewhere browsers have no WebMCP.

If the app already registers tools (search for `modelContext`, `toolManager`,
`toolname`), extend that code and keep its style. If there is a
`.webmcpify/manifest.json`, an older version of this skill was here: see the end
of `references/patterns.md`.

## 2. Propose

Pick the few actions a person would hand to an assistant: finding, filtering,
filling in, creating, changing. Rather five good tools than thirty. Agents read
every description, and similar tools get confused. Leave out what is only
navigation or decoration.

- Name: verb first, `snake_case`, at most 30 characters: `search_orders`.
- On server-rendered sites a tool exists only on the page that has its form. Let the
  tool for the list return the links to those pages.
- One tool for one request. If two tools could answer the same sentence, merge them.
- Parameters take what a person would say. If a tool needs an id, another tool has
  to return it.
- A normal HTML form that sends its fields as they are becomes a tool through
  attributes. Everything else is registered in JavaScript.

Show the user this table and what you left out and why, then ask for approval:

| Tool | What it does | Effect | Uses | Approved | Checked |
|---|---|---|---|---|---|
| `list_orders` | Returns the orders in the list | reads | the rendered list | | |
| `search_orders` | Filters the order list by text | changes the page | `OrderList.setQuery` | | |
| `create_order` | Creates an order | **server** | `POST /orders` through `OrderForm` | | |

Then write the table and the list of what was left out to `WEBMCP.md` in the
repository root. That file is the
memory between sessions and later the documentation. If the user is not there to
answer, stop here.

## 3. Build

Read `references/patterns.md` for the case at hand: React, other frameworks, server-rendered
pages, forms, navigation.

Copy `templates/webmcpify.ts` (or `.js`) into the app and leave its header as it is.
Put the tools into a file next to it:

```js
import { registerTools } from './webmcpify.js';
import { searchOrders } from '../orders.js';

registerTools([{
  name: 'search_orders',
  naturalLanguageProperties: {
    description: 'Filters the order list on this page by customer name or order number.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Name or number, as the user said it' } },
      required: ['query'],
      additionalProperties: false,
    },
    outputSchema: {},
    annotations: { effectHint: 'modifies', outputTrustHint: 'untrusted' },
  },
  async execute({ query }) {
    const orders = await searchOrders(query);
    return { count: orders.length, orders: orders.slice(0, 10) };
  },
}]);
```

- This is the shape of the current draft. The runtime translates it for Chrome's
  origin trial and does nothing in other browsers.
- Return a short JSON value, once the page shows the result. Throw an `Error` with
  a sentence the agent can act on if it did not work.
- The runtime checks `required`, `type`, `enum` and unknown parameters. Everything
  else the form would refuse, `execute` has to refuse too. It may be stricter, for
  example refuse an empty name.

## 4. Check

Write `webmcp.check.mjs` next to the app's tests, or in the repository root, start the app with test data and run

```sh
node <this skill>/scripts/check.mjs webmcp.check.mjs
```

It needs Node 22 and Chrome, nothing else. `references/checking.md` describes the file
and how to read failures. For every tool: one normal call with the change
visible in the page afterwards, one call it must refuse, and clean-up for what it
created. Use test accounts and test data only. If a check would have a real effect
such as an e-mail, ask first or leave it out and say so.

Then run it with `--plain`, which opens the same pages without WebMCP and reports script
errors. Run the app's own build, linter and tests.

## 5. Report

Fill in **Checked** in `WEBMCP.md` with date and Chrome version, or the reason why not.
Tell the user, briefly:

- which tools exist and which of them were really called, in which Chrome
- what was left out, and what you could not check
- that visitors get the tools only with an origin trial token or once Chrome ships
  WebMCP, and that few agents use them today (`references/browsers.md`)

Go through `git diff` once more: every change belongs to an approved tool.
