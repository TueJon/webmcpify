import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const runtime = await readFile(new URL('../skills/webmcpify/templates/webmcpify.js', import.meta.url));
const draft = process.argv.includes('--toolmanager');
const flags = ['--enable-features=WebMCP,WebMCPTesting', '--disable-background-networking'];
if (draft) flags.push('--enable-blink-features=WebMCPv2');
const server = createServer((request, response) => {
  if (request.url === '/runtime.js') {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end(runtime);
    return;
  }
  const alternate = 'http://localhost:' + server.address().port;
  const fields = '<input name="text" required><button>Send</button></form>';
  const declarations = '<form toolautosubmit toolname="fixture_form" tooldescription="Echo fixture text">' + fields +
    '<form toolname="fixture_manual" tooldescription="Wait for manual submit">' + fields;
  const content = request.url === '/' ?
    '<iframe src="' + alternate + '/child" allow="tools ' + alternate + '"></iframe>' +
    '<iframe src="' + alternate + '/blocked"></iframe>' : '';
  response.writeHead(200, {
    'content-type': 'text/html',
    'permissions-policy': request.url === '/blocked' ? 'tools=()' : 'tools=(self "' + alternate + '")',
  });
  response.end('<!doctype html>' + declarations + content);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: flags,
  });
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  const added = [];
  const removed = [];
  cdp.on('WebMCP.toolsAdded', event => added.push(...event.tools));
  cdp.on('WebMCP.toolsRemoved', event => removed.push(event));
  let cdpError;
  try { await cdp.send('WebMCP.enable'); } catch (error) { cdpError = String(error); }
  await page.goto('http://127.0.0.1:' + server.address().port);
  const result = await page.evaluate(async () => {
    const mc = document.modelContext;
    const manager = window.toolManager;
    const register = manager?.registerTool ? manager : mc;
    const schemas = {
      description: 'Echo a fixture value.',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
      outputSchema: { type: 'object', properties: { text: { type: 'string' } } },
    };
    const attempt = async fn => {
      try { return { value: await fn() }; }
      catch (error) { return { error: error.name, message: error.message }; }
    };
    const list = async options => {
      const tools = await mc.getTools(options);
      return tools.map(tool => tool.name);
    };
    const find = async name => (await mc.getTools()).find(tool => tool.name === name);
    const run = (tool, args, options) => typeof tool.execute === 'function'
      ? tool.execute(args, options)
      : mc.executeTool(tool, args, options);
    const make = (name, execute, properties = schemas) => typeof manager?.registerTool === 'function'
      ? { name, execute, naturalLanguageProperties: properties }
      : { name, execute, ...properties };
    const state = {
      surface: {
        toolManager: typeof manager?.registerTool,
        waitForToolsUntil: typeof manager?.waitForToolsUntil,
        modelContextRegisterTool: typeof mc?.registerTool,
        modelContextExecuteTool: typeof mc?.executeTool,
      },
    };
    if (!register?.registerTool || !mc?.getTools) return state;
    const registration = new AbortController();
    const tool = make('fixture_echo', input => ({ text: input.text }));
    await register.registerTool(tool, { signal: registration.signal });
    const handle = await find('fixture_echo');
    state.metadata = {
      inputSchema: handle.inputSchema, outputSchema: handle.outputSchema,
      handleExecute: typeof handle.execute, sourceIsWindow: handle.source === window,
    };
    state.execution = await attempt(() => run(handle, { text: 'first' }));
    state.duplicate = await attempt(() => register.registerTool(tool));
    state.missingOutputSchema = await attempt(() => register.registerTool(
      make('fixture_missing_output', () => ({}), { description: schemas.description, inputSchema: schemas.inputSchema }),
      { signal: registration.signal },
    ));
    await Promise.resolve().then(() => register.registerTool({ name: 'fixture_unnamed_metadata', execute: () => ({}) }, { signal: registration.signal }))
      .then(() => { state.noMetadata = true; }, error => { state.noMetadata = String(error); });
    state.webVisible = await list();
    registration.abort();
    state.afterAbort = await list();
    state.stale = await attempt(() => run(handle, { text: 'stale' }));
    const replacement = new AbortController();
    await register.registerTool(make('fixture_echo', () => ({ text: 'replacement' })), { signal: replacement.signal });
    state.replacedHandle = await attempt(() => run(handle, { text: 'stale' }));
    state.replacement = await attempt(async () => run(await find('fixture_echo'), {}));
    replacement.abort();

    const preaborted = AbortSignal.abort();
    state.registrationPreabort = await attempt(() => register.registerTool(
      make('fixture_preaborted', () => ({})), { signal: preaborted },
    ));
    state.preabortedVisible = (await list()).includes('fixture_preaborted');

    const { createToolScope } = await import('/runtime.js');
    let notifyStarted;
    const started = new Promise(resolve => { notifyStarted = resolve; });
    let notifyFinished;
    const finished = new Promise(resolve => { notifyFinished = resolve; });
    let finish;
    const hold = new Promise(resolve => { finish = resolve; });
    let calls = 0;
    let callbackAborted;
    const scope = createToolScope('fixture', [{
      name: 'fixture_runtime',
      description: 'Exercise the vendored runtime and its default schemas.',
      annotations: { readOnlyHint: true },
      async execute(_input, options) {
        calls++;
        notifyStarted();
        await hold;
        callbackAborted = options?.signal?.aborted;
        notifyFinished();
        return {};
      },
    }]);
    state.runtimeReady = await scope.ready;
    const runtimeHandle = await find('fixture_runtime');
    const caller = new AbortController();
    const pending = attempt(() => run(runtimeHandle, {}, { signal: caller.signal }));
    await Promise.race([started, pending]);
    caller.abort();
    state.callerAbort = await pending;
    await new Promise(resolve => setTimeout(resolve, 50));
    finish();
    if (calls) await finished;
    state.callbackAborted = callbackAborted;
    state.runtimeCalls = calls;
    scope();
    state.runtimeDisposed = !(await find('fixture_runtime'));

    const registrationInFlight = new AbortController();
    let releaseInvocation;
    let markInvoked;
    const invoked = new Promise(resolve => { markInvoked = resolve; });
    let registrationAbortCancelledCallback;
    await register.registerTool(make('fixture_running', async (_input, options) => {
      markInvoked();
      await new Promise(resolve => { releaseInvocation = resolve; });
      registrationAbortCancelledCallback = options?.signal?.aborted;
      return {};
    }), { signal: registrationInFlight.signal });
    const runningHandle = await find('fixture_running');
    const running = attempt(() => run(runningHandle, {}));
    await Promise.race([invoked, running]);
    registrationInFlight.abort();
    releaseInvocation?.();
    state.registrationAbortRunning = await running;
    state.registrationAbortCancelledCallback = registrationAbortCancelledCallback;
    state.runningRemoved = !(await find('fixture_running'));

    const events = [];
    const form = document.querySelector('form');
    form.addEventListener('submit', event => {
      event.preventDefault();
      event.respondWith(Promise.resolve({ text: new FormData(form).get('text') }));
    });
    for (const target of new Set([mc, register, window])) {
      const label = target === window ? 'window' : target === mc ? 'modelContext' : 'toolManager';
      for (const event of ['toolactivated', 'toolcancel']) {
        target.addEventListener(event, e => events.push({ label, type: e.type, name: e.toolName }));
      }
    }
    const formTool = await find('fixture_form');
    state.formExecution = await attempt(() => run(formTool, { text: 'form' }));
    // Agent fill without autosubmit stays pending until the caller aborts.
    const manual = new AbortController();
    let markActivated;
    const activated = new Promise(resolve => { markActivated = resolve; });
    for (const target of new Set([mc, register, window])) {
      target.addEventListener('toolactivated', markActivated, { once: true });
    }
    const manualTool = await find('fixture_manual');
    const formPending = attempt(() => run(manualTool, { text: 'cancel' }, { signal: manual.signal }));
    await Promise.race([activated, formPending, new Promise(resolve => setTimeout(resolve, 500))]);
    manual.abort();
    state.formCancel = await formPending;
    const removalTool = await find('fixture_manual');
    const removal = new AbortController();
    const removalPending = attempt(() => run(removalTool, { text: "remove" }, { signal: removal.signal }));
    await new Promise(resolve => setTimeout(resolve, 50));
    document.querySelector('[toolname="fixture_manual"]').remove();
    state.formRemoval = await Promise.race([removalPending, new Promise(resolve => setTimeout(() => resolve("pending"), 250))]);
    removal.abort();
    await removalPending;
    state.events = events;
    return state;
  });
  await page.evaluate(async () => {
    const { createToolScope } = await import('/runtime.js');
    const scope = createToolScope('workbench', [{
      name: 'fixture_workbench', description: 'Read an owned fixture.',
      async execute() { return { worked: true }; },
    }]);
    if (!await scope.ready) throw new Error('Workbench fixture tool did not register');
    window.__WEBMCPIFY_WORKBENCH__ = {
      open: true,
      expectedTools: [{ id: 'fixture_workbench', status: 'approved', mutating: false }],
    };
  });
  const workbench = await readFile(new URL('../skills/webmcpify/templates/webmcp-workbench.js', import.meta.url), 'utf8');
  await page.addScriptTag({ content: workbench });
  const panel = page.locator('#webmcpify-workbench');
  await panel.locator('.tool-row', { hasText: 'fixture_workbench' }).click({ timeout: 2500 });
  await panel.locator('.run').click({ timeout: 2500 });
  await page.waitForFunction(() => document.querySelector('#webmcpify-workbench').shadowRoot
    .querySelector('.result').textContent.includes('worked'), null, { timeout: 2500 });
  const workbenchEvidence = await panel.getAttribute('data-evidence');

  const blocked = page.frames().find(frame => frame.url().endsWith('/blocked'));
  const deniedByPolicy = await blocked.evaluate(async () => {
    const { createToolScope } = await import('/runtime.js');
    const scope = createToolScope('blocked', [{
      name: 'fixture_blocked', description: 'Check the tools permissions policy.',
      async execute() { return {}; },
    }], { onError() {} });
    return !await scope.ready;
  });
  const child = page.frames().find(frame => frame.url().endsWith('/child'));
  const childRegistration = await child.evaluate(async parentOrigin => {
    const { createToolScope } = await import('/runtime.js');
    const tool = {
      description: 'Test cross-origin visibility.',
      async execute() { return { child: true }; },
    };
    window.fixtureChildScopes = [
      createToolScope('child-private', [{ ...tool, name: 'child_private' }]),
      createToolScope('child-shared', [{ ...tool, name: 'child_shared' }], { exposedTo: [parentOrigin] }),
    ];
    return Promise.all(window.fixtureChildScopes.map(scope => scope.ready));
  }, new URL(page.url()).origin);
  const gates = await page.evaluate(async childOrigin => {
    const mc = document.modelContext;
    const select = tools => tools.filter(tool => tool.name.startsWith('child_'));
    const defaultTools = select(await mc.getTools());
    const optInTools = select(await mc.getTools({ fromOrigins: [childOrigin] }));
    const saved = optInTools.find(tool => tool.name === 'child_shared');
    window.fixtureChildHandle = saved;
    return { default: defaultTools.map(t => t.name), optIn: optInTools.map(t => t.name),
      sourceMatches: !!saved && saved.source === document.querySelector('iframe').contentWindow };
  }, new URL(child.url()).origin);
  await page.locator('iframe').first().evaluate(iframe => iframe.remove());
  gates.detached = await page.evaluate(async () => {
    const handle = window.fixtureChildHandle;
    if (!handle) return null;
    const sourceIsNull = handle.source === null;
    try {
      const value = typeof handle.execute === 'function'
        ? await handle.execute({})
        : await document.modelContext.executeTool(handle, {});
      return { sourceIsNull, value };
    } catch (error) {
      return { sourceIsNull, error: error.name };
    }
  });
  const visibility = added.map(({ name, inputSchema, outputSchema, annotations }) => ({
    name, inputSchema, outputSchema, annotations,
  }));
  console.log(JSON.stringify({
    date: new Date().toISOString(), browser: browser.version(), flags, cdpError, result,
    childRegistration, gates, deniedByPolicy, workbenchEvidence, cdp: { added: visibility, removed },
  }, null, 2));

  assert.equal(result.surface.toolManager, draft ? 'function' : 'undefined');
  assert.equal(result.metadata.handleExecute, draft ? 'function' : 'undefined');
  assert.deepEqual(result.execution, { value: '{"text":"first"}' });
  assert.equal(result.runtimeReady, true);
  assert.equal(result.runtimeDisposed, true);
  assert.equal(result.runtimeCalls, 1);
  assert.equal(result.callbackAborted, true);
  assert.equal(result.callerAbort.error, 'AbortError');
  assert.equal(result.runningRemoved, true);
  assert.equal(result.formCancel.error, 'AbortError');
  assert.equal(workbenchEvidence, 'native');
  assert.deepEqual(childRegistration, [true, true]);
  assert.equal(deniedByPolicy, true);
  assert.equal(result.preabortedVisible, false);
  assert.equal(result.registrationPreabort.error, 'AbortError');
  assert.equal(result.registrationAbortCancelledCallback, false);
  assert.deepEqual(result.registrationAbortRunning, { value: '{}' });
  assert.deepEqual(result.formExecution, { value: '{"text":"form"}' });
  assert.ok(result.events.some(event => event.type === 'toolcancel' &&
    event.name === 'fixture_manual' && event.label === (draft ? 'toolManager' : 'modelContext')));
  assert.equal(result.formRemoval.error, draft ? 'AbortError' : 'UnknownError');
  assert.ok(gates.detached?.error);
  assert.deepEqual(gates.default, []);
  assert.deepEqual(gates.optIn, ['child_shared']);
  assert.ok(visibility.some(tool => tool.name === 'fixture_runtime'));
  if (draft) {
    assert.equal(gates.sourceMatches, true);
    assert.equal(gates.detached.sourceIsNull, true);
    assert.equal(result.replacedHandle.error, 'NotFoundError');
    assert.equal(result.missingOutputSchema.error, 'TypeError');
    assert.ok(result.webVisible.includes('fixture_unnamed_metadata'));
    assert.ok(!visibility.some(tool => tool.name === 'fixture_unnamed_metadata'));
    assert.deepEqual(visibility.find(tool => tool.name === 'fixture_runtime').outputSchema, {});
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
