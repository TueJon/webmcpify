import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasHandleExecute, isStubObjectExecute, normalizeResult, parseInputSchema } from '../skills/webmcpify/templates/webmcp-compat.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const specSrc = readFileSync(join(root, 'skills/webmcpify/templates/webmcp.spec.ts'), 'utf8');

/**
 * Extract the REAL page.evaluate callback body from templates/webmcp.spec.ts,
 * strip TS-only syntax, and run it via new Function against a mock document.
 * This executes the shipped adapter — not a reimplementation — so breaking
 * the discriminator, branches, or normalization in the template fails here.
 */
function loadTemplateExecuteTool() {
  const blockStart = specSrc.indexOf('async function executeTool');
  const blockEnd = specSrc.indexOf('async function waitForTool');
  const block = specSrc.slice(blockStart, blockEnd);
  const sig = 'async ({ name, args, inputMode }) => {';
  const sigAt = block.indexOf(sig);
  const argMarker = '{ name, args, inputMode: executeInputMode },';
  const endAt = block.lastIndexOf(argMarker);
  assert.ok(sigAt >= 0 && endAt > sigAt, 'executeTool page.evaluate callback not found in template');
  let body = block.slice(sigAt + sig.length, endAt).replace(/[\s},]*$/, '');
  body = body
    .replace(/\(t: \{ name: string \}\)/g, '(t)')
    .replace(/\(r: unknown\)/g, '(r)')
    .replace(/\(e as any\)/g, '(e)')
    .replace(/\(document as any\)/g, '(document)')
    .replace(/\(mc as any\)/g, '(mc)')
    .replace(/\(r as string\)/g, '(r)');
  return (name, args, modelContext, inputMode = 'object') =>
    new Function('name', 'args', 'inputMode', 'document', `return (async () => {${body}})()`)(name, args, inputMode, { modelContext });
}

test('LLM envelope: string|object/undefined inputSchema → object parameters', () => {
  assert.deepEqual(parseInputSchema(JSON.stringify({ type: 'object', properties: { q: { type: 'string' } }, required: ['q'] })), { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] });
  assert.deepEqual(parseInputSchema({ type: 'object', properties: {} }), { type: 'object', properties: {} });
  assert.deepEqual(parseInputSchema(undefined), { type: 'object', properties: {} });
});

test('helpers: normalizeResult maps undefined/null/string/object; hasHandleExecute/isStubObjectExecute', () => {
  assert.equal(normalizeResult(undefined), null, 'undefined must become null, not leak through');
  assert.equal(normalizeResult(null), null);
  assert.equal(normalizeResult('already-string'), 'already-string');
  assert.equal(normalizeResult({ ok: true }), JSON.stringify({ ok: true }));
  assert.equal(normalizeResult(5), '5');
  assert.equal(hasHandleExecute({ execute: async () => {} }), true, 'draft handles and older stubs carry .execute');
  assert.equal(hasHandleExecute({ inputSchema: { type: 'object' } }), false, 'legacy handles can lack .execute');
  assert.equal(hasHandleExecute({}), false);
  assert.equal(isStubObjectExecute({ __webmcpStubObjectMode: true }), true, 'explicit stub-object mode flag');
  assert.equal(isStubObjectExecute({}), false, 'native has no stub-object flag');
  assert.equal(isStubObjectExecute({ __webmcpStubObjectMode: false }), false);
});

test('webmcp.spec.ts page.evaluate is browser-serializable and heuristic-free', () => {
  const block = specSrc.slice(specSrc.indexOf('async function executeTool'), specSrc.indexOf('async function waitForTool'));
  assert.ok(block.includes('const normalizeResult'), 'normalize helper defined inside evaluate');
  assert.ok(!block.includes('[native code]'), 'provenance heuristic must not return (wrapped native breaks it)');
  assert.ok(!block.match(/typeof tool\?*\.?inputSchema === 'string'/), 'schema-shape discriminator must not return (omitted schemas break it)');
  assert.ok(block.includes("inputMode === 'object' ? args : JSON.stringify(args)"), 'adapter supports current object and legacy string input');
  assert.ok(!block.includes('e instanceof TypeError'), 'no TypeError retry — handler must not double-execute');
  assert.ok(!block.match(/Failed to parse/), 'no exception-message matching — use explicit capability');
  assert.ok(block.includes("typeof tool?.execute === 'function'"), 'stub discriminator via tool.execute');
  assert.ok(block.includes('__webmcpStubObjectMode'), 'spec-shaped stub via explicit mc.__webmcpStubObjectMode');
  assert.match(specSrc, /async function detectExecuteInputMode/);
  assert.match(specSrc, /Side-effect-free verification/);
});

test('template executeTool: Chrome 150 mode uses string input', async () => {
  const seen = [];
  const exec = loadTemplateExecuteTool();
  const mc = {
    getTools: async () => [{ name: 't', inputSchema: JSON.stringify({ type: 'object' }) }],
    executeTool: async (tool, input) => {
      seen.push(typeof input);
      assert.equal(typeof input, 'string', 'native path must pass a JSON string');
      return JSON.stringify({ ok: true, sku: 'abc' });
    },
  };
  const out = await exec('t', { q: 'hi' }, mc, 'json-string');
  assert.equal(out, JSON.stringify({ ok: true, sku: 'abc' }));
  assert.deepEqual(seen, ['string'], 'no wasted retry when the string succeeds');
});

test('template executeTool: wrapped Chrome 150 mode uses string input', async () => {
  const exec = loadTemplateExecuteTool();
  const nativeImpl = async (tool, input) => {
    assert.equal(typeof input, 'string', 'wrapped native still needs the JSON string');
    if (typeof input !== 'string') throw new TypeError('native expects JSON string');
    return JSON.stringify({ ok: true });
  };
  const mc = {
    getTools: async () => [{ name: 't', inputSchema: JSON.stringify({ type: 'object' }) }],
    // instrumentation wrapper — stringifies as JS source, forwards to native
    executeTool: async (...a) => nativeImpl(...a),
  };
  assert.equal(await exec('t', { q: 'hi' }, mc, 'json-string'), JSON.stringify({ ok: true }));
});

test('template executeTool: WRAPPED native with OMITTED inputSchema → string input', async () => {
  const exec = loadTemplateExecuteTool();
  const nativeImpl = async (tool, input) => {
    assert.equal(typeof input, 'string', 'native zero-param tool still needs JSON-string args');
    assert.equal(input, '{}');
    return JSON.stringify({ ok: true });
  };
  const mc = {
    getTools: async () => [{ name: 't' }], // no inputSchema — Chrome 150 native zero-param tool
    executeTool: async (...a) => nativeImpl(...a),
  };
  assert.equal(await exec('t', {}, mc, 'json-string'), JSON.stringify({ ok: true }));
});

test('template executeTool: stub via tool.execute with OMITTED inputSchema → object', async () => {
  const exec = loadTemplateExecuteTool();
  const mc = {
    getTools: async () => [{ name: 't', execute: async (args) => {
      assert.deepEqual(args, {}, 'stub receives object even without schema');
      return { ok: true };
    } }],
  };
  assert.equal(await exec('t', {}, mc), JSON.stringify({ ok: true }));
});

test('template executeTool: stub via tool.execute with object schema → object', async () => {
  const exec = loadTemplateExecuteTool();
  const mc = {
    getTools: async () => [{ name: 't', inputSchema: { type: 'object' }, execute: async (args) => {
      assert.deepEqual(args, { q: 'hi' });
      return { ok: true };
    } }],
  };
  assert.equal(await exec('t', { q: 'hi' }, mc), JSON.stringify({ ok: true }));
});

test('template executeTool: stub tool carrying .execute (no mc.executeTool) — object input, incl. undefined result', async () => {
  const exec = loadTemplateExecuteTool();
  const mc = {
    getTools: async () => [{ name: 't', inputSchema: { type: 'object' }, execute: async (a) => {
      assert.deepEqual(a, { q: 'hi' }, 'stub tool.execute receives the object');
      return { ok: true, echo: a.q };
    } }],
  };
  assert.equal(await exec('t', { q: 'hi' }, mc), JSON.stringify({ ok: true, echo: 'hi' }), 'stub branch reached and normalized');

  const mcUndefined = {
    getTools: async () => [{ name: 't', inputSchema: { type: 'object' }, execute: async () => undefined }],
  };
  assert.equal(await exec('t', {}, mcUndefined), null, 'undefined stub result must normalize to null');
});

test('template executeTool: spec-shaped stub via mc.executeTool(object) with present schema — no .execute', async () => {
  const exec = loadTemplateExecuteTool();
  const seen = [];
  const mc = {
    __webmcpStubObjectMode: true,
    getTools: async () => [{ name: 't', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } }],
    executeTool: async (tool, input) => {
      seen.push(typeof input);
      assert.equal(typeof input, 'object', 'spec-shaped stub must receive object, not string');
      assert.deepEqual(input, { q: 'hi' });
      if (typeof input === 'string') throw new TypeError('inputObject must be an object');
      return { ok: true };
    },
  };
  const out = await exec('t', { q: 'hi' }, mc);
  assert.equal(out, JSON.stringify({ ok: true }));
  assert.deepEqual(seen, ['object']);
});

test('template executeTool: spec-shaped stub via mc.executeTool(object) with OMITTED inputSchema', async () => {
  const exec = loadTemplateExecuteTool();
  const seen = [];
  const mc = {
    __webmcpStubObjectMode: true,
    getTools: async () => [{ name: 't' }], // no inputSchema — zero-param spec stub
    executeTool: async (tool, input) => {
      seen.push(typeof input);
      assert.equal(typeof input, 'object', 'stub zero-param must receive object');
      assert.deepEqual(input, {});
      return { ok: true };
    },
  };
  assert.equal(await exec('t', {}, mc), JSON.stringify({ ok: true }));
  assert.deepEqual(seen, ['object']);
});

test('template executeTool: spec-shaped stub respects explicit mode even when wrapped', async () => {
  const exec = loadTemplateExecuteTool();
  const stubImpl = async (tool, input) => {
    assert.equal(typeof input, 'object', 'wrapped stub-object still needs object');
    return { ok: true };
  };
  const mc = {
    __webmcpStubObjectMode: true,
    getTools: async () => [{ name: 't', inputSchema: JSON.stringify({ type: 'object' }) }],
    executeTool: async (...a) => stubImpl(...a),
  };
  assert.equal(await exec('t', { q: 'hi' }, mc), JSON.stringify({ ok: true }));
});

test('template executeTool: current native mode uses object input even with omitted schema', async () => {
  const exec = loadTemplateExecuteTool();
  const mc = {
    getTools: async () => [{ name: 't' }],
    executeTool: async (tool, input) => {
      assert.equal(typeof input, 'object', 'current native contract receives an object');
      assert.deepEqual(input, { q: 'hi' });
      return JSON.stringify({ ok: true });
    },
  };
  assert.equal(await exec('t', { q: 'hi' }, mc), JSON.stringify({ ok: true }));
});

test('template executeTool: current native handler failure after mutation is never retried', async () => {
  const exec = loadTemplateExecuteTool();
  let calls = 0; let mutations = 0;
  const nativeImpl = async (tool, input) => {
    calls++; mutations++;
    throw new TypeError('handler bug after mutation');
  };
  const mc = {
    getTools: async () => [{ name: 't', inputSchema: JSON.stringify({ type: 'object' }) }],
    executeTool: async (...a) => nativeImpl(...a), // wrapped
  };
  await assert.rejects(() => exec('t', {}, mc), /handler bug/);
  assert.equal(calls, 1, 'handler must be invoked exactly once');
  assert.equal(mutations, 1, 'mutation must not double-execute');
});

test('template executeTool: unregistered tool rejects with a clear error', async () => {
  const exec = loadTemplateExecuteTool();
  const mc = { getTools: async () => [], executeTool: async () => 'unused' };
  await assert.rejects(() => exec('missing', {}, mc), /is not registered/);
});
