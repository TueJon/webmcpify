import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { compile } from '../build/runtime.mjs';
import { registerTools } from '../skills/webmcpify/templates/webmcpify.js';

const tool = (extra = {}, annotations) => ({
  name: 'a_tool',
  naturalLanguageProperties: { title: 'T', description: 'D', inputSchema: { type: 'object' }, outputSchema: { type: 'object' }, annotations },
  execute: () => ({ done: true }),
  ...extra,
});
const fake = (registerTool = async () => {}) => {
  const calls = [];
  return { calls, registerTool: (...args) => { calls.push(args); return registerTool(...args); } };
};
afterEach(() => { delete globalThis.document; delete globalThis.toolManager; });

test('webmcpify.js is built from webmcpify.ts (npm run build)', () => {
  assert.equal(readFileSync(new URL('../skills/webmcpify/templates/webmcpify.js', import.meta.url), 'utf8'), compile());
});

test('does nothing without WebMCP', async () => {
  const remove = registerTools([tool()], assert.fail);
  assert.equal(await remove.ready, false);
  remove();
});

test('prefers window.toolManager and passes the signal in both places', async () => {
  globalThis.toolManager = fake();
  globalThis.document = { modelContext: fake() };
  const remove = registerTools([tool()]);
  assert.equal(await remove.ready, true);
  assert.equal(document.modelContext.calls.length, 0);
  const [[registered, options]] = toolManager.calls;
  assert.equal(registered.naturalLanguageProperties.description, 'D');
  assert.equal(registered.signal, options.signal);
  remove();
  assert.equal(options.signal.aborted, true);
});

test('translates metadata and hints for the origin trial', async () => {
  globalThis.document = { modelContext: fake() };
  const hints = [undefined, { effectHint: 'none', outputTrustHint: 'untrusted' }, { effectHint: 'modifies', audienceHint: 'developer' }, { effectHint: 'consequential' }];
  await registerTools(hints.map((hint) => tool({}, hint))).ready;
  const seen = document.modelContext.calls.map(([{ annotations: a }]) => [a.readOnlyHint, a.consequentialHint, a.untrustedContentHint, a.debugging]);
  assert.deepEqual(seen, [[false, false, false, false], [true, false, true, false], [false, false, false, true], [false, true, false, false]]);
  const [{ title, description, outputSchema, naturalLanguageProperties }] = document.modelContext.calls[0];
  assert.deepEqual([title, description, outputSchema, naturalLanguageProperties], ['T', 'D', { type: 'object' }, undefined]);
});

for (const [name, registerTool] of [
  ['rejects', async ({ name: n }) => { if (n === 'bad') throw new Error('no'); }],
  ['throws', ({ name: n }) => { if (n === 'bad') throw new Error('no'); }],
]) test(`registers all or none when the browser ${name}`, async () => {
  globalThis.document = { modelContext: fake(registerTool) };
  const errors = [];
  const { ready } = registerTools([tool(), tool({ name: 'bad' })], (error) => errors.push(error.message));
  assert.equal(await ready, false);
  assert.deepEqual(errors, ['no']);
  assert.equal(document.modelContext.calls[0][1].signal.aborted, true);
});

test('removing before registration has finished is not an error', async () => {
  globalThis.toolManager = fake((_, { signal }) => new Promise((_done, fail) => signal.addEventListener('abort', () => fail(signal.reason))));
  const remove = registerTools([tool()], assert.fail);
  await Promise.resolve();
  remove();
  assert.equal(await remove.ready, false);
});

test('tells the browser to wait for the registration', async () => {
  const waited = [];
  globalThis.document = { modelContext: { ...fake(), waitForToolsUntil: (promise) => waited.push(promise) } };
  const { ready } = registerTools([tool()]);
  assert.deepEqual(waited, [ready]);
});

test('checks input before execute and tells the browser', async () => {
  globalThis.toolManager = fake();
  const inputs = [];
  await registerTools([tool({
    naturalLanguageProperties: { description: 'D', outputSchema: {}, inputSchema: { type: 'object', properties: { n: { type: 'integer' }, s: { type: ['string', 'null'] }, list: { type: 'array' } }, required: ['n'] } },
    execute: (input, { signal }) => { inputs.push(input); assert(signal instanceof AbortSignal); },
  })]).ready;
  const { execute } = toolManager.calls[0][0];
  assert.equal(await execute({ n: 1, s: null, list: [], other: 1 }), null);
  await assert.rejects(execute(), { message: '"n" is required.' });
  await assert.rejects(execute({ n: 1.5, s: 2, list: {} }), { message: '"n" must be of type integer; "s" must be of type string or null; "list" must be of type array.' });
  await assert.rejects(execute({ n: 1, s: 2, toString: 1 }), { message: '"s" must be of type string or null.' });
  await assert.rejects(execute([1]), { message: 'The input must be an object.' });
  assert.equal(inputs.length, 1);
});

test('compares every kind of enum value and never runs the tool on another one', async () => {
  globalThis.toolManager = fake();
  const inputs = [];
  await registerTools([tool({
    naturalLanguageProperties: { description: 'D', outputSchema: {}, inputSchema: { type: 'object', properties: {
      text: { enum: ['a', 'b'] },
      object: { type: 'object', enum: [{ id: 1, at: { x: [1] } }] },
      list: { type: 'array', enum: [[1, 2], []] },
      mixed: { enum: ['a', 1, null, { id: 1 }, [1]] },
    } } },
    execute: (input) => { inputs.push(input); },
  })]).ready;
  const { execute } = toolManager.calls[0][0];
  const valid = [
    { text: 'b' }, { object: { at: { x: [1] }, id: 1 } }, { list: [1, 2] }, { list: [] },
    { mixed: 'a' }, { mixed: 1 }, { mixed: null }, { mixed: { id: 1 } }, { mixed: [1] },
  ];
  for (const input of valid) await execute(input);
  assert.deepEqual(inputs, valid);
  for (const input of [
    { text: 'c' }, { text: ['a'] }, { object: { id: 1 } }, { object: { id: 1, at: { x: [2] } } }, { object: { id: 1, at: { x: [1] }, more: 1 } },
    { object: {} }, { list: [2, 1] }, { list: [1] }, { list: { 0: 1, 1: 2 } },
    { mixed: 'b' }, { mixed: '1' }, { mixed: 0 }, { mixed: false }, { mixed: {} }, { mixed: { id: '1' } }, { mixed: { 0: 1 } }, { mixed: [] },
  ]) await assert.rejects(execute(input), /must be one of/, JSON.stringify(input));
  await assert.rejects(execute({ mixed: 2 }), { message: '"mixed" must be one of a, 1, null, {"id":1}, [1].' });
  assert.deepEqual(inputs, valid);
});

test('hands errors to the origin trial as a result, but not a cancellation', async () => {
  globalThis.document = { modelContext: fake() };
  await registerTools([tool({ execute: () => { throw new Error('Closed on Sundays.'); } })]).ready;
  const { execute } = document.modelContext.calls[0][0];
  assert.deepEqual(await execute({}), { toolError: 'Closed on Sundays.' });
  await assert.rejects(execute({}, { signal: AbortSignal.abort() }), /Closed/);
});
