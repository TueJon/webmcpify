# Changelog

All notable changes to webmcpify are recorded here. WebMCP is still evolving;
this log makes API and verification changes visible without requiring readers to
reconstruct them from git history.

## [Unreleased]

## [0.8.0] — December 2026

The skill was rebuilt. It does the same job with about a sixth of the text.

- **Current API.** Tools are written in the shape of the draft of 24 December 2026
  (`window.toolManager`, `naturalLanguageProperties`, `effectHint`). The runtime translates
  them for the origin trial, tested from Chrome 156. It passes the abort signal both ways
  that exist: as second argument (draft) and as member of the tool (Chromium 162.0.8240).
- **New check script** `scripts/check.mjs`. It needs Node 22 and Chrome and replaces the
  Playwright template, its compatibility helper and the install recipe. It also works
  headless; the old rule "headed only" was outdated.
- **`WEBMCP.md`** in the target repository replaces `.webmcpify/manifest.json` and `report.md`.
- The runtime compares input with the schema, because browsers do not, and hands error
  messages to agents in the origin trial, which otherwise replaces them.
- Removed: the mutation journal, the Workbench, parity mode, the discovery layer
  (`/.well-known/webmcp`), `dispatchAndWait`, `singleFlight`, `createToolScope`, `exposedTo`,
  the fallback to `navigator.modelContext` and support for JSON text as input (Chrome 150).
- The recording of a scripted demo is replaced by two complete runs on public apps in `examples/`.
- Includes the ToolManager work from pull request #33 and the schema fix from #31.

Moving from 0.7: `skills/webmcpify/references/patterns.md`, last section.

## [0.7.2] — 2026-11-30

- Preserve original opaque Tool handles during Workbench execution; explicitly
  project display metadata and reject stale simulation registrations.
- Snapshot input/output schemas in simulation, detect output-only contract drift,
  and type optional output metadata without claiming automatic validation.
- Reconcile framework tool ownership, native verification and Site tools guidance
  with dated primary documentation and Chrome 156/159 fixture observations.
- Document optional Chrome 160 asynchronous registration readiness and add its
  feature-detected ambient type. Completion, success and verification remain separate.
- Maintain isolated public CI runners and the patched Node test runtime.

## [0.7.1] — 2026-10-12

- Preserve the original execution callback options and signal through the TS/JS
  result guards; retain the existing null/undefined guard and single-flight behavior.
- Add caller cancellation to the event bridge, including preabort without dispatch,
  cooperative handler signalling, unknown-outcome errors, and listener/timer cleanup.
  Registration disposal remains separate; application tools are never retried automatically.
- Date current-draft/Chrome compatibility guidance, type callback options and
  ModelContext activation/cancellation events plus the debugging annotation, and
  distinguish serialized native results from callback values and simulation evidence.
- Align Workbench imperative simulation with execution cancellation, omitted input
  and serialized returns; add JS/transpiled-TS regressions. Simulation is not proof
  of current native Chrome behavior.
- Correct the README release callout to describe v0.7.0's existing mutation journal.

- Refresh dated source boundaries: imperative API remains a CG draft, declarative
  forms are Chrome experimental implementation / separate exploration after upstream
  PR #338, and current Site tools model/workspace guidance is dated 2026-10-12.

## [0.7.0] — 2026-09-19

- Added a dependency-free host-side mutation journal for verification runners.
  It acquires the permanent manifest sidecar through `flock(1)` or macOS/FreeBSD
  `lockf(1)` descriptor mode, migrates missing journals, and fails closed when no supported
  advisory lock is available. A stable manifest/sidecar identity plus inode,
  link and journal validation reject replacement or corrupt safety state.
- Wired the Playwright template's valid, invalid and cleanup mutation examples
  through durable pre-dispatch and settlement hooks. Atomic manifest replacement
  now writes and fsyncs a sibling temporary file, renames it, and fsyncs the
  directory while the sidecar lock remains held.
- Added regressions for two-runner exclusion, cleanup linkage, pre-dispatch
  persistence failure, runner death with a retained `started` entry,
  malformed journals, sidecar attacks, canonical argument fingerprints, and
  legacy-manifest migration.

## [0.6.1] — 2026-09-19

- Pinned the verification harness install to the versions the skill is tested with
  (`@playwright/test` matching the Workbench's Playwright) and run its local binary
  instead of `npx`, preventing version drift in the direct harness dependencies and
  package downloads when the harness runs.

## [0.6.0] — 2026-09-19

- Tightened eval execution with reviewed versions, bounded runs and approved data;
  added independent mutation-effect checks and React/Svelte lifecycle acceptance.

- Added input-aware re-verification on resume: retain valid evidence, invalidate
  affected tools after app/runtime/browser changes, and reconcile uncertain
  interrupted mutations before retrying. A stable sidecar OS lock now serializes
  scan-through-settlement across atomic manifest replacement. Status remains read-only.

- Removed automatic unpinned guidance-package execution. Current official guides
  are read without executing a package; optional CLI use requires an exact reviewed
  version and user authorization. Scoped verification to dedicated target-app test
  contexts, with local redacted evidence and explicit untrusted-content boundaries.

## [0.5.1] — 2026-09-14

- Updated verification for the CG draft and Chrome's 2026-09-11 execution
  contract: `executeTool` now receives a JavaScript object, while Chrome 150's
  deprecated JSON-string input remains supported through a temporary,
  side-effect-free capability probe. Real application tools are invoked exactly
  once, so a post-mutation handler failure cannot trigger a compatibility retry.
- Kept current and older browser evidence comparable: the harness and visual
  Workbench accept object or stringified enumerated schemas, and the native proof
  records whether the browser exposes `consequentialHint` instead of pinning the
  Chrome 150 omission.

## [0.5.0] — 2026-09-09

- Added an agent-launched, dependency-free visual WebMCP Workbench with the
  WebMCPify palette, responsive desktop/phone layouts, manifest comparison,
  schema-driven arguments, structured results, mutation confirmation, and
  explicit `Native` versus `Simulated` evidence. The portable simulation is
  development-only and never counts as native verification.
- Added the CG draft's `consequentialHint` across ambient types, inventory,
  integration, security, manifest examples, and verification so significant
  real-world or non-reversible effects are signaled without weakening the
  application's actual safety boundaries. Verification records the dated Chrome
  150 omission instead of falsely claiming native enumeration support.
- Added native/stub I/O compat: the harness uses an explicit adapter mode —
  stub `tool.execute(object)` or spec-shaped `mc.executeTool(object)` when
  `mc.__webmcpStubObjectMode` is set, native `mc.executeTool(JSON string)` otherwise
  (preserved when wrapped, zero-param tools included) with no retry so handler
  `TypeError` never double-executes; stub object results normalize to JSON strings
  (undefined→null). Ships a shared `templates/webmcp-compat.js` vendored with the
  harness; ambient types widen `executeTool` input/result to the dual contract;
  deterministic tests execute the actual template adapter, wrapped native and
  spec-shaped stub included.
- Added an explicit `curated | parity` coverage choice, policy-backed inventory
  verdicts, and a required route→tool coverage map (an element census for parity).
- Made secure context, verification origin, backend origins and CORS assumptions
  DETECT gates instead of late verification surprises.
- Guarded imperative tools against bare `null`/`undefined` results and documented
  deferred route changes after a structured result.
- Classified failures before retry counting, reset counters after contract changes,
  and made skips state the impossibility class and evidence.
- Hardened headed-Chrome verification around environment-provided origins and
  dedicated profiles, and added dated ChatGPT Site tools guidance.
- Split deterministic WebMCP smoke verification from probabilistic tool-selection
  and journey evals, added trajectory-led failure diagnosis for `webmcp-evals`
  0.0.4, and dated Puppeteer's Chrome 151+ harness requirement.
- Documented ChatGPT Site tools' current top-level imperative-only compatibility
  boundary separately from the broader WebMCP APIs verified in Chrome.

## [0.4.0] — 2026-08-17

- Migrated persistent runs to Manifest v3 with explicit auth fixtures, client vs.
  server mutation classes, tool annotations, and path-based setup records.
- Added approval-gated off-page discovery through `/.well-known/webmcp`, with a
  generated manifest template and drift requirements.
- Updated the runtime and verification contract for the current
  `document.modelContext` surface, including native enumeration and execution.
- Added a deterministic proof app, an uncut 63-second Chrome recording, before and
  after manifests, the complete integration patch, and reproducible verification.
- Expanded directory metadata so marketplaces describe the project as a WebMCP
  agent skill rather than an MCP server.

[0.4.0]: https://github.com/TueJon/webmcpify/releases/tag/v0.4.0
[0.5.0]: https://github.com/TueJon/webmcpify/compare/v0.4.0...v0.5.0
[0.5.1]: https://github.com/TueJon/webmcpify/compare/v0.5.0...v0.5.1
[0.6.0]: https://github.com/TueJon/webmcpify/compare/v0.5.1...v0.6.0
[0.6.1]: https://github.com/TueJon/webmcpify/compare/v0.6.0...v0.6.1
[0.7.0]: https://github.com/TueJon/webmcpify/compare/v0.6.1...v0.7.0
[0.7.1]: https://github.com/TueJon/webmcpify/compare/v0.7.0...v0.7.1
[0.7.2]: https://github.com/TueJon/webmcpify/compare/v0.7.1...v0.7.2
[Unreleased]: https://github.com/TueJon/webmcpify/compare/v0.7.2...HEAD
