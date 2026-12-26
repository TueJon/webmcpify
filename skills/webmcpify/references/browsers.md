# Browsers and agents, as of 26 December 2026

This moves fast. If this page is more than a few weeks old, look at
[Chrome's update log](https://developer.chrome.com/docs/ai/webmcp/updates) and the
[implementation status](https://github.com/webmachinelearning/webmcp/blob/main/implementation-status.md)
before you tell the user anything about support.

## Who supports it

| | |
|---|---|
| Chrome 149 to 161, Edge 150 | Origin trial, `document.modelContext`. Visitors have it only if the site sends a token. The trial can be extended up to Chrome 166. |
| Chrome 162 | Planned to ship `window.toolManager` (stable on 2 February 2027). The team asked for approval on 23 December. No approval had been published. |
| Firefox | Mozilla's position is "positive" since 16 December. Nothing implemented. |
| Safari | WebKit opposes the proposal. |
| Agents that call tools | ChatGPT and Codex in the built-in browser of the ChatGPT desktop app ("Site tools"). Opera AI. Brave Leo is announced for January 2027. |

**Use is close to zero.** Chrome counted on 24 December that 0.96 % of page loads
register a tool and 0.000005 % call one through the page API. Built-in agents may not be
included in the second number. Do not promise the user traffic.

## Getting it to visitors

- Until Chrome ships it: register the origin for the
  [trial](https://developer.chrome.com/origintrials/#/register_trial/4163014905550602241)
  and send the token as `<meta http-equiv="origin-trial" content="…">` or as a header.
  The user has to do that. Expired tokens are ignored silently.
- Locally: `chrome://flags/#enable-webmcp-testing`. DevTools lists tools under
  Application → WebMCP and can run them.
- In ChatGPT: open the page in the built-in browser, then Site tools → Available site
  tools. [OpenAI's guide](https://learn.chatgpt.com/docs/webmcp)

## What differs between the two generations

Measured in Chrome 156.0.8078.47, 159.0.8154.112, 161.0.8219.4 and, for the new API,
162.0.8240.0 with `--enable-blink-features=WebMCPv2`.

| | Origin trial | Draft of 24 December |
|---|---|---|
| Register | `document.modelContext.registerTool` | `window.toolManager.registerTool` |
| Metadata | flat | in `naturalLanguageProperties`, both schemas mandatory |
| Hints | `readOnlyHint`, `consequentialHint`, `untrustedContentHint` | `effectHint`, `outputTrustHint`, `audienceHint` |
| Remove | signal in the second argument | the draft says second argument, Chromium 162.0.8240 takes it as member of the tool |
| Result for the caller | JSON text | JSON value |
| Error in `execute` | message is lost, so the runtime returns `{ toolError: "…" }` | message arrives |
| Find tools | `getTools()` | `new ToolSource(window).tools` |
| Input that violates the schema | reaches `execute` | reaches `execute` |

**Tested from Chrome 156.** Chrome 149 had the API on `navigator` and Chrome 150 took text as
input. The runtime registers nothing in 149, which does no harm, and the check script does not work
with either. Browsers update themselves, so this hardly concerns visitors.

`templates/webmcpify` levels these differences on the page's side, `scripts/check.mjs`
on the caller's side. Never use `getTools`, `ToolSource` or `execute` on tools in the app itself.

Not part of any specification: `/.well-known/webmcp`, `<link rel="webmcp">`, `toolaction`,
"readiness scores". No browser reads them. Add them only if the user asks.
