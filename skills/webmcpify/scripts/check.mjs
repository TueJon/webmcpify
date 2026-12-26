#!/usr/bin/env node
/**
 * Calls WebMCP tools in a real Chrome and checks what they did.
 *
 *   node check.mjs <checks file> [--url <origin>] [--only <tool>] [--next | --plain] [--headed]
 *
 * --next   also switches on window.toolManager, the API of the current draft
 *          (needs Chrome 162 or newer)
 * --plain  leaves WebMCP off and lists script errors on the pages, to see that
 *          visitors without WebMCP notice nothing. Calls no tools.
 * --headed shows the browser window
 * --no-sandbox  needed as root, for example in a container. Only for your own app.
 *
 * Needs Node 22 and Chrome, nothing else. CHROME_PATH picks another Chrome.
 * The browser gets an empty temporary profile. No call is ever repeated.
 * The format of the checks file is described in references/checking.md.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const LIMIT = 15_000;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function findChrome() {
  const { CHROME_PATH, PROGRAMFILES, LOCALAPPDATA } = process.env;
  if (CHROME_PATH) return CHROME_PATH;
  const found = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/opt/google/chrome/chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    PROGRAMFILES && join(PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    LOCALAPPDATA && join(LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
  ].find((path) => path && existsSync(path));
  if (!found) throw new Error('Chrome not found. Set CHROME_PATH.');
  return found;
}

/** Starts Chrome and returns a function that sends DevTools commands to one tab. */
async function launch({ next, plain, headed, 'no-sandbox': unprotected }) {
  if (process.getuid?.() === 0 && !unprotected) throw new Error('Chrome does not run as root. Use another user, or --no-sandbox in a container.');
  const profile = mkdtempSync(join(tmpdir(), 'webmcp-check-'));
  const chrome = spawn(findChrome(), [
    `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    plain ? '--disable-features=WebMCP,WebMCPTesting' : '--enable-features=WebMCP,WebMCPTesting', ...(next ? ['--enable-blink-features=WebMCPv2'] : []),
    ...(headed ? [] : ['--headless=new', '--window-size=1280,900']),
    ...(unprotected ? ['--no-sandbox'] : []), 'about:blank',
  ], { stdio: 'ignore' });
  let failure;
  chrome.on('error', (error) => { failure = error; });
  const exited = new Promise((done) => { chrome.on('exit', done); chrome.on('error', done); });
  let send;
  const close = async () => {
    const quit = new Promise((done) => { setTimeout(done, 3000).unref(); });
    // Asked to close, Chrome also ends its helper processes, which write to the profile.
    send?.('Browser.close').catch(() => {});
    if (!send) chrome.kill();
    await Promise.race([exited, quit]);
    chrome.kill();
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch (error) {
      console.error(`Could not remove the temporary profile: ${error.message}`);
    }
  };
  try {
    const portFile = join(profile, 'DevToolsActivePort');
    const deadline = Date.now() + LIMIT;
    let port;
    while (!port) {
      if (failure || chrome.exitCode !== null) throw failure ?? new Error(`Chrome ended with code ${chrome.exitCode}`);
      if (Date.now() > deadline) throw new Error('Chrome did not start in time');
      await sleep(50);
      if (existsSync(portFile)) [port] = readFileSync(portFile, 'utf8').split('\n');
    }
    const base = `http://127.0.0.1:${port}/json`;
    const { Browser: version } = await (await fetch(`${base}/version`)).json();
    let tab;
    while (!(tab = (await (await fetch(`${base}/list`)).json()).find(({ type }) => type === 'page'))) await sleep(50);
    const socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('No connection to Chrome')); });

    const waiting = new Map();
    const listeners = new Map();
    let id = 0;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (!message.id) return listeners.get(message.method)?.(message.params);
      const { done, fail } = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.error) fail(new Error(message.error.message)); else done(message.result);
    };
    socket.onclose = () => { for (const { fail } of waiting.values()) fail(new Error('Chrome closed the connection')); };
    send = (method, params = {}) => new Promise((done, fail) => {
      waiting.set(++id, { done, fail });
      socket.send(JSON.stringify({ id, method, params }));
    });
    return { send, on: (event, listener) => listeners.set(event, listener), version, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/** What a check can do with the page. */
function createPage({ send, on }, origin) {
  const page = { dialogs: 'dismiss', errors: [] };
  let loads = 0;
  on('Page.loadEventFired', () => { loads += 1; });
  on('Page.javascriptDialogOpening', () => {
    send('Page.handleJavaScriptDialog', { accept: page.dialogs === 'accept' }).catch(() => {});
  });
  on('Runtime.exceptionThrown', ({ exceptionDetails: d }) => page.errors.push(d.exception?.description ?? d.text));

  page.eval = async (code, ...args) => {
    const expression = typeof code === 'function' ? `(${code})(${args.map((a) => JSON.stringify(a) ?? 'undefined').join()})` : code;
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  page.waitFor = async (code, ...args) => {
    const deadline = Date.now() + 5000;
    for (;;) {
      let last;
      try {
        const value = await page.eval(code, ...args);
        if (value) return value;
      } catch (error) { last = error; }
      if (Date.now() > deadline) throw new Error(`Waited 5 s in vain for ${code}${last ? ` (${last.message})` : ''}`);
      await sleep(50);
    }
  };
  /** Runs an action that loads another page and waits for that page. */
  page.navigates = async (action) => {
    const before = loads;
    await action();
    const deadline = Date.now() + LIMIT;
    while (loads === before) {
      if (Date.now() > deadline) throw new Error('No page was loaded');
      await sleep(20);
    }
  };
  const navigate = async (url) => {
    const { errorText } = await send('Page.navigate', { url });
    if (errorText) throw new Error(`${url}: ${errorText}`);
  };
  page.goto = async (path) => {
    const url = new URL(path, origin).href;
    // From the same page, an address that differs only after the # would load nothing.
    if (url.includes('#')) await page.navigates(() => navigate('about:blank'));
    await page.navigates(() => navigate(url));
  };
  page.url = () => page.eval(() => location.pathname + location.search + location.hash);
  page.text = (selector = 'body') => page.eval((s) => document.querySelector(s)?.innerText ?? null, selector);
  page.click = async (selector) => {
    const [x, y] = await page.waitFor((s) => {
      const element = document.querySelector(s);
      element?.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = element?.getBoundingClientRect();
      return box?.width ? [box.x + box.width / 2, box.y + box.height / 2] : null;
    }, selector);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
  };
  page.fill = async (selector, value) => {
    await page.waitFor((s) => {
      const element = document.querySelector(s);
      element?.focus();
      element?.select?.();
      return !!element;
    }, selector);
    await send('Input.insertText', { text: value });
  };
  return page;
}

/** Runs in the page: the registered tools, whichever API the browser has. */
const LIST = `(async () => {
  const describe = (tools) => { globalThis.__webmcpTools = tools; return tools.map((t) => ({
    name: t.name, description: t.description,
    inputSchema: typeof t.inputSchema === 'string' ? JSON.parse(t.inputSchema) : t.inputSchema ?? null })); };
  if (typeof ToolSource === 'function') {
    const source = globalThis.__webmcpSource ??= new ToolSource(window);
    return describe([...source.tools]);
  }
  if (document.modelContext?.getTools) return describe([...await document.modelContext.getTools()]);
  return null;
})()`;

const CALL = async (name, input) => {
  const tool = globalThis.__webmcpTools.find((t) => t.name === name);
  try {
    const value = tool.execute ? await tool.execute(input) : await document.modelContext.executeTool(tool, input);
    return { value: value ?? null, trial: !tool.execute };
  } catch (error) {
    return { error: error.message };
  }
};

function createTool(page, name) {
  const find = async () => {
    const deadline = Date.now() + 5000;
    for (;;) {
      const tools = await page.eval(LIST);
      if (!tools) throw new Error('This page has no WebMCP. Is the origin https or localhost?');
      const tool = tools.find((candidate) => candidate.name === name);
      if (tool) return tool;
      if (Date.now() > deadline) throw new Error(`Not registered here. Registered: ${tools.map((t) => t.name).join(', ') || 'nothing'}`);
      await sleep(50);
    }
  };
  /** Resolves to { value }, { error } or, if the call left the page, { value: null }. */
  let calls = 0;
  const start = async (input = {}) => {
    await find();
    calls += 1;
    let timer;
    const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(`No result after ${LIMIT / 1000} s`)), LIMIT); });
    const outcome = Promise.race([page.eval(CALL, name, input), late]).then(({ value, error, trial }) => {
      if (error !== undefined) return { error };
      if (!trial) return { value };
      let result = value;
      // The origin trial returns results as JSON text.
      if (typeof result === 'string') try { result = JSON.parse(result); } catch { /* plain text */ }
      // How templates/webmcpify hands over an error in the origin trial.
      if (result && typeof result === 'object' && Object.keys(result).join() === 'toolError') return { error: result.toolError };
      return { value: result };
    }, (error) => {
      if (/navigated|context was destroyed|Cannot find context/i.test(error.message)) return { value: null };
      throw error;
    }).finally(() => clearTimeout(timer));
    outcome.catch(() => {});
    return { outcome };
  };
  const finish = ({ value, error }) => {
    if (error !== undefined) throw new Error(`The tool failed: ${error}`);
    return value;
  };
  return {
    find,
    called: () => calls > 0,
    /** Calls the tool and returns its result. Fails if the tool fails. */
    call: async (input) => finish(await (await start(input)).outcome),
    /** Calls the tool, expects it to fail and returns the message. */
    fails: async (input) => {
      const { value, error } = await (await start(input)).outcome;
      if (error === undefined) throw new Error(`Expected an error for ${JSON.stringify(input)}, got ${JSON.stringify(value)}`);
      return error;
    },
    /** Fills a form that waits for a person to submit it. `await result()` after the click. */
    start: async (input) => {
      const { outcome } = await start(input);
      return { result: async () => finish(await outcome) };
    },
  };
}

async function main() {
  const { values: options, positionals: [file] } = parseArgs({
    allowPositionals: true,
    options: { url: { type: 'string' }, only: { type: 'string' }, next: { type: 'boolean' }, plain: { type: 'boolean' }, headed: { type: 'boolean' }, 'no-sandbox': { type: 'boolean' } },
  });
  if (!file) throw new Error('Usage: node check.mjs <checks file> [--url <origin>] [--only <tool>] [--next | --plain] [--headed]');
  if (options.next && options.plain) throw new Error('--next and --plain exclude each other');
  const { default: config } = await import(pathToFileURL(resolve(file)).href);
  const origin = options.url ?? config.url;
  const names = Object.keys(config.tools).filter((name) => !options.only || name === options.only);
  if (!names.length) throw new Error('No checks to run');

  const chrome = await launch(options);
  let failed = 0;
  const report = (ok, name, detail) => {
    if (!ok) failed += 1;
    console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `  ${detail}` : ''}`);
  };
  try {
    await chrome.send('Page.enable');
    await chrome.send('Runtime.enable');
    const page = createPage(chrome, origin);
    await page.goto('/');
    const api = await page.eval(() => (globalThis.toolManager ? 'window.toolManager' : document.modelContext ? 'document.modelContext' : 'no WebMCP'));
    console.log(`${chrome.version}, ${api}, ${origin}, ${new Date().toISOString().slice(0, 10)}`);
    if (options.next && api !== 'window.toolManager') throw new Error('--next needs Chrome 162 or newer. Set CHROME_PATH.');
    if (options.plain && api !== 'no WebMCP') throw new Error('This Chrome has WebMCP switched on. --plain needs one without it.');
    await config.setup?.(page);

    const seen = new Map();
    for (const name of names) {
      const { at: place = '/', check } = config.tools[name];
      const at = typeof place === 'function' ? await place() : place;
      const began = Date.now();
      page.dialogs = 'dismiss';
      page.errors.length = 0;
      if (options.plain && seen.has(at)) continue;
      try {
        await page.goto(at);
        if (options.plain) {
          seen.set(at, at);
          await sleep(300);
          if (page.errors.length) throw new Error(`Script error on the page: ${page.errors[0]}`);
          report(true, at);
          continue;
        }
        const tool = createTool(page, name);
        await tool.find();
        for (const other of await page.eval(LIST)) seen.set(other.name, at);
        const { called, ...given } = tool;
        await check({ ...given, page });
        if (!called()) throw new Error('The check never called the tool');
        if (page.errors.length) throw new Error(`Script error on the page: ${page.errors[0]}`);
        report(true, name, `${at}  ${Date.now() - began} ms`);
      } catch (error) {
        report(false, name, `${at}\n  ${error.message.replaceAll('\n', '\n  ')}`);
      }
    }
    if (!options.plain) for (const [name, at] of seen) if (!(name in config.tools)) report(false, name, `${at}\n  Registered, but there is no check for it`);
  } finally {
    await chrome.close();
  }
  console.log(failed ? `${failed} failed` : options.plain ? 'No script errors without WebMCP' : `${names.length} tools checked`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 2;
});
