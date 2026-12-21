# Native compatibility — documentation checked 2026-12-21

WebMCP is evolving. These are separate evidence levels; simulation results are
not native browser acceptance.

## Native ToolManager matrix, 2026-12-21

These fixtures used fresh profiles and owned HTTP loopback pages with
`--enable-features=WebMCP,WebMCPTesting`. The Chrome for Testing column also
used `--enable-blink-features=WebMCPv2`. Chrome 162.0.8229.0 with just the
first flag pair still exposes the legacy registration and execution transport.
The [December 18 CG draft](https://webmachinelearning.github.io/webmcp/) moves
registration and readiness to `window.toolManager` and keeps discovery on
`document.modelContext`. The [Chrome origin-trial guide](https://developer.chrome.com/docs/ai/webmcp)
and [Puppeteer WebMCP guide](https://pptr.dev/guides/webmcp) describe their own
surfaces and prerequisites.

| Loopback observation | Chrome 156.0.8078.47 | Chrome for Testing 162.0.8229.0 with WebMCPv2 |
|---|---|---|
| Imperative registration and execution | Flat metadata on ModelContext, executeTool with object input | Nested metadata on ToolManager, execute on original Tool handle |
| Browser WebMCP debugger feed | Lists runtime tool and a tool omitting the output schema | Lists runtime tool with both schemas. Missing nested output schema throws TypeError. A tool without natural-language metadata appears in page enumeration only |
| Registration already aborted | AbortError, tool absent | AbortError, tool absent |
| Registration abort during imperative execution | Tool removed, started call completed | Tool removed, started call completed |
| Execution abort | Caller and cooperative callback observe abort | Caller and cooperative callback observe abort |
| Saved handle after disposal and same-name replacement | UnknownError after disposal, then resolves to replacement | NotFoundError after disposal and after replacement. Fresh handle invokes replacement |
| Declarative form with automatic submit | Form result returned | Form result returned |
| Manual declarative form execution aborted | AbortError and activation/cancel events on ModelContext | AbortError and activation/cancel events on ToolManager and ModelContext |
| Manual form removed during execution | UnknownError | AbortError |
| Cross-origin child with tools permission | Empty by default. Matching fromOrigins and exposedTo expose only the opted-in tool | Same |
| Child with tools permissions policy disabled | Registration unavailable | Registration unavailable |
| Child source and execution after iframe detachment | Source unavailable, execution rejects | Source identifies the live child, becomes null after detachment, execution rejects |
| Native Workbench and headed Playwright example | Execute by ModelContext | Execute by Tool handle |

Run the matrix from the repository root:

```sh
node tests/toolmanager-native-fixture.mjs > legacy.json
CHROME_BIN=/path/to/chrome-162 node tests/toolmanager-native-fixture.mjs --toolmanager > draft.json
```

The runtime supplies an object input schema when omitted and the unconstrained
JSON Schema `{}` when output is unspecified. Supply real schemas for known
contracts. Keep the existing registration signal and hold the scope until
teardown. For genuinely asynchronous setup, feature-detect
`(window.toolManager ?? document.modelContext)?.waitForToolsUntil?.(setup)`
and await registration success separately. This fixture checked method
availability. It did not measure browser-agent readiness timing.

CDP metadata establishes observation by the browser's WebMCP debugger feed.
For ChatGPT or Codex in the built-in browser, check Available site tools on a
supported model and account or workspace. [OpenAI Site tools documentation](https://learn.chatgpt.com/docs/webmcp).

The [upstream Chrome 162 WPT run](https://wpt.fyi/results/webmcp?run_id=6196099413704704)
had three failing subtests involving declarative unregister and inactive-document
source. The local iframe-detachment case and form-removal outcome are narrower
loopback observations. The matrix does not claim general WPT conformance.

## Documentation for the earlier ModelContext generation

The [CG draft](https://webmachinelearning.github.io/webmcp/) specifies callback
options containing an execution signal, optional input defaulting to `{}`, and
JSON serialization of successful imperative results. Under that draft algorithm,
a callback returning `"done"` produces JSON-quoted text; native Chrome scalar
behavior can differ (see the Nov9 observations below and open
[issue #361](https://github.com/webmachinelearning/webmcp/issues/361)). Callback
values, draft expectations and native results are separate boundaries.
Browser-owned `null` for declarative
navigation is separate from the runtime guard against absent imperative results.

The [Chrome imperative guide](https://developer.chrome.com/docs/ai/webmcp/imperative-api)
(updated 2026-11-26) documents execution cancellation via callback `{ signal }`,
preservation of in-flight executions from Chrome 153, deprecation of JSON-string
input from Chrome 155, the `debugging` annotation from Chrome 156, and
`outputSchema` from Chrome 159. The guide describes the owner as `source`.
The guide updated 2026-11-26 also documents `waitForToolsUntil()` from Chrome
160. It delays browser-agent observations until registration promises settle or
a timeout expires, not in-page `getTools()`. Rejection still ends readiness;
registration success must be checked independently. The CG draft dated 2026-11-29
leaves timeout duration implementation-defined; Chrome documents ten seconds.
See `integrate.md` for the feature-detected pattern. No local Chrome 160 readiness
proof was run; the observations below establish only their named browser surfaces.

The [Chrome declarative guide](https://developer.chrome.com/docs/ai/webmcp/declarative-api)
(updated 2026-09-25) documents `agentInvoked` and `respondWith` after
`preventDefault()`. Activation/cancellation events target `document.modelContext`;
window event handlers are unsupported from Chrome 156. Declarative submission and
navigation are not covered by imperative simulation.

As checked 2026-10-12, the CG draft covers the imperative API. [Upstream PR #338](https://github.com/webmachinelearning/webmcp/pull/338),
merged 2026-10-08, removed its declarative section; declarative forms remain an
experimental Chrome implementation with the guide above and a separate explainer.
This documentation update does not extend the dated native evidence below.

## Accepted native evidence: Chrome 150

Governor report: `/tmp/webmcpify-native-browser-governor-report.md`, run
2026-10-05T05:31:43.012Z, Chrome 150.0.7871.186, headed with WebMCP and
WebMCPTesting, temporary synthetic loopback fixture only:

| Probe | Observed result |
|---|---|
| Callback options | Second argument absent; no execution signal received. |
| Caller abort | Caller rejected with AbortError; delayed side effect still ran. |
| Registration abort during execution | Tool disappeared; caller rejected with UnknownError; callback continued and side effect ran. |
| Omitted execute input | TypeError requiring two arguments; callback was not invoked. |

These observations do not establish modern cancellation, omitted-input defaults,
or current-draft result serialization in Chrome 150. Use the existing side-effect-free
input capability probe to select object versus legacy JSON-string input; never
retry a real application tool to discover compatibility.

## Accepted native evidence: Chrome Beta 156

Governor evidence: `/tmp/webmcpify-beta-governor-evidence.json`, run
2026-10-05T05:38:51.840Z, Chrome Beta 156.0.8078.4, headless with WebMCP and
WebMCPTesting, temporary synthetic loopback fixture only. All five probes pass:

| Probe | Observed result |
|---|---|
| Input shape | Object input invoked the callback exactly once. |
| Callback options | Second argument contained an AbortSignal. |
| Caller abort | Started callback received the signal; caller rejected with AbortError; cooperative handler suppressed the delayed side effect. |
| Registration abort during execution | Tool disappeared; already-started callback completed, side effect ran, and caller fulfilled. |
| Omitted execute input | Callback invoked once with `{}`. |

Successful object-callback results arrived as serialized JSON strings: the callback
object `{ accepted: true }` produced the string `{"accepted":true}`. `unregisterTool`
was absent; removal was tested only through the registration AbortSignal, not a
distinct unregister operation. These five probes do not establish native WPT,
declarative submission/navigation, or debugging-annotation conformance.

## Read-only native observations: Chrome 156 stable, 2026-11-09

Headed Chrome 156.0.8078.47 with WebMCP/WebMCPTesting and Playwright 1.61.1,
fresh dedicated context, ephemeral loopback fixture and read-only synthetic tools:

| Callback value | Native result | Draft-shaped Workbench simulation |
|---|---|---|
| string `hi` | unquoted string `hi` | JSON-quoted text |
| object `{a:1}` | JSON text | JSON text |
| number / boolean / null | strings `3` / `true` / `null` | same |
| undefined / function | string `undefined` | rejection |
| BigInt `1n` | string `1` | rejection |
| nested BigInt / thrown error | UnknownError rejection | TypeError / Error rejection |

Input schemas were isolated from source/enumeration mutation, and four invalid
input schemas rejected. `outputSchema` was absent from enumeration; four invalid
output schemas were ignored by this installed browser. Native output-metadata
propagation/deep-copy conformance is therefore unsupported, not verified. The
[Nov2 draft addition](https://github.com/webmachinelearning/webmcp/pull/254)
defines optional outputSchema and schema JSON snapshot semantics; it does not
guarantee automatic output validation or application authorization.

Three target-document calls (registration, enumeration, execution) on a
same-origin iframe denied `tools` rejected with NotAllowedError. The initial
about:blank replacement evaluation timed out after 12 seconds; no document-
lifetime pass is claimed. Experimental `waitForToolsUntil` was not invoked.
These custom observations are not WPT conformance or Chrome158 acceptance.

The corrected simulation JSON-snapshots both schemas at registration, rejects
serialization failures and returns fresh schema copies at enumeration. It models
draft metadata/serialization semantics, not every installed browser. Preserve raw
native results and absent-result guards; a mismatch is not permission to retry
application mutations or discard unknown-outcome journal entries.

## Read-only Tool identity observations, 2026-11-23

Headed Chrome 156.0.8078.47 and cached Chrome for Testing 159.0.8154.6 with
WebMCP/WebMCPTesting and Playwright 1.61.1. A parent document enumerated and
executed a read-only synthetic tool from a same-origin iframe.

| Probe | Chrome 156.0.8078.47 | Chrome for Testing 159.0.8154.6 |
|---|---|---|
| Enumerated shape | Mutable dictionary with own fields | Read-only prototype getters, no enumerable own fields |
| Copy passed to `executeTool` | Shallow spread invoked the original | Spread rejected with TypeError |
| Omitted schemas and annotations | Undefined | Null |
| Supplied `outputSchema` | Unavailable | Exposed |
| Source of a live frame | `window` matched the child, `source` unavailable | `window` matched the child, `source` unavailable |
| Original handle after same-name re-registration | Invoked replacement | NotFoundError |
| Original handle after same-origin frame navigation and same-name registration | Invoked replacement | InvalidStateError |
| Original handle after frame detachment | InvalidStateError | InvalidStateError |

Chrome 159 rejected all stale attempts before callback dispatch. Both builds
returned different wrapper objects on repeated enumeration and rejected
`structuredClone`. [CG PR #348](https://github.com/webmachinelearning/webmcp/pull/348)
describes registration identity underneath these wrappers and a nullable
`source` getter for the owning document. The local builds did not expose that
getter. The navigation rows above called through a still-active parent context.
The earlier saved-caller-context timeout, opaque-origin and scalar results
retain their separately measured limits.

Keep the exact enumerated handle for execution. Project metadata explicitly for
UI or assertions, including when a prototype exposes the fields. A metadata
match cannot establish registration identity on legacy dictionary builds.
Use a browser with registration-bound handles when stale rejection is required.

## Read-only serialization observations, 2026-12-14

The [CG change](https://github.com/webmachinelearning/webmcp/pull/410) checks
the serialized form of both schemas and execution input. JSON objects and
arrays pass. Primitive and null values produced by `toJSON()` reject with
`TypeError`, before registration or invocation.

| Probe | Chrome 156.0.8078.47 | Chrome for Testing 161.0.8216.0 |
|---|---|---|
| Input schema serialized as a primitive or null | Registration fulfilled, tool absent from enumeration | TypeError, tool absent |
| Output schema serialized as a primitive or null | Registration fulfilled, output schema unavailable | TypeError, tool absent |
| Execution input serialized as a primitive or null | UnknownError, zero callback calls | TypeError, zero callback calls |
| Execution input serialized as an object or array | Callback received the value once | Callback received the value once |
| Omitted execution input | Callback received `{}` once | Callback received `{}` once |

Both builds passed the five lifecycle and input-shape probes. Build
161.0.8216.0 contains [Chromium CL 8901317](https://chromium-review.googlesource.com/c/chromium/src/+/8901317)
and passed all 24 cases in the synthetic loopback fixture. Run
`node tests/native-compatibility-browser.mjs --require-serialization` with
`CHROME_BIN` set to a build containing that change. Set `NATIVE_REPORT` and
`NATIVE_EVIDENCE` to choose output paths.

The simulator checks the same JSON object/array boundary for schemas and
execution input. Its compatibility path still decodes JSON-string arguments
containing objects or arrays. The native input capability probe still selects
the browser's mode before invoking application tools.

## Local runtime and verification boundaries

Forward `options?.signal` unchanged through wrappers to the fourth argument:

```ts
execute: singleFlight((input, options?: ToolExecuteCallbackOptions) =>
  dispatchAndWait('webmcp:save', input, 10000, options?.signal)),
```

The bridge handles preabort without dispatch, cooperative cancellation and cleanup.
Handlers must pass the dispatched signal to asynchronous work and check it before
committing state. Cancellation/timeout leaves an unknown outcome when handlers or
servers continue; inspect state before a manual retry. Registration disposal removes
availability and is not an execution-cancellation mechanism.

`tests/parity.test.mjs` compares JS and transpiled TS client runtime behavior;
`tests/workbench.test.mjs` tests imperative simulation (default input, serialized
returns and execution/registration separation). `tests/workbench-browser.mjs` tests
the Workbench UI using simulation, not native API conformance. Mutation-journal
checks in `tests/manifest-lock.test.mjs` cover host-side durable dispatch/settlement,
locking and interrupted entries; neither journaling nor cancellation guarantees
exactly-once effects. No continuation-token support is implemented here.
