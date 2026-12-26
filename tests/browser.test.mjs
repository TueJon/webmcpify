/**
 * The checker and the runtime together in a real Chrome. Uses the installed Chrome,
 * and with CHROME_NEXT=/path/to/chrome-162 also the API of the current draft.
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const checker = path('../skills/webmcpify/scripts/check.mjs');
let server;
let url;

before(async () => {
  server = createServer((request, response) => {
    const script = request.url === '/webmcpify.js';
    response.setHeader('content-type', script ? 'text/javascript' : 'text/html');
    response.end(request.url === '/sent?to=Ada' ? '<title>Sent</title>'
      : readFileSync(path(script ? '../skills/webmcpify/templates/webmcpify.js' : 'fixture/index.html')));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const run = (file, args = [], env = {}) => new Promise((done) => {
  execFile(process.execPath, [checker, path(file), '--url', url, ...args], { env: { ...process.env, ...env } },
    (error, stdout, stderr) => done({ code: error?.code ?? 0, output: stdout + stderr }));
});

const generations = [['origin trial', 'document.modelContext', [], {}]];
if (process.env.CHROME_NEXT) generations.push(['current draft', 'window.toolManager', ['--next'], { CHROME_PATH: process.env.CHROME_NEXT }]);

describe('in Chrome', { concurrency: true }, () => {
  for (const [name, api, args, env] of generations) {
    test(`${name}: every tool of the fixture passes`, async () => {
      const { code, output } = await run('fixture/webmcp.check.mjs', args, env);
      assert.equal(code, 0, output);
      assert.match(output, new RegExp(api.replace('.', '\\.')));
      assert.match(output, /4 tools checked/);
    });
    test(`${name}: broken checks fail`, async () => {
      const { code, output } = await run('fixture/broken.check.mjs', args, env);
      assert.equal(code, 1, output);
      assert.match(output, /✗ add_note[^✗]*The tool failed: "text" is required/);
      assert.match(output, /✗ say_nothing[^✗]*Expected an error/);
      assert.match(output, /✗ missing_tool[^✗]*Not registered here/);
      assert.match(output, /✗ search_notes[^✗]*never called the tool/);
      assert.match(output, /✗ send_note[^✗]*there is no check for it/);
      assert.match(output, /5 failed/);
    });
  }
  if (process.env.CHROME_NEXT) test('--next refuses a Chrome without window.toolManager', async () => {
    const { code, output } = await run('fixture/webmcp.check.mjs', ['--next']);
    assert.equal(code, 2, output);
    assert.match(output, /needs Chrome 162/);
  });
  test('--plain opens each page once without WebMCP', async () => {
    const { code, output } = await run('fixture/webmcp.check.mjs', ['--plain']);
    assert.equal(code, 0, output);
    assert.match(output, /no WebMCP/);
    assert.equal(output.match(/✓/g).length, 2, output);
  });
});
