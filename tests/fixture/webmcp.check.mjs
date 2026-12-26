import assert from 'node:assert/strict';

export default {
  tools: {
    add_note: {
      async check({ call, fails, find, page }) {
        assert.equal(await page.eval(() => window.registered), true);
        assert.equal((await find()).inputSchema.required[0], 'text');
        assert.deepEqual(await call({ text: 'Eggs' }), { count: 3, cancellable: true });
        assert.match(await page.text('#notes'), /Eggs/);
        assert.equal(await fails({ text: ' ' }), 'The note must not be empty.');
        assert.equal(await fails({}), '"text" is required.');
        assert.equal(await fails({ text: 1, colour: 'green', x: 1 }), '"text" must be of type string; "colour" must be one of red, blue; "x" is not a parameter.');
        assert.deepEqual(await page.eval(() => window.registerAgain()), { ok: false, errors: ['InvalidStateError'] });
        await page.click('#clear');
        assert.match(await page.text('#notes'), /Eggs/);
        page.dialogs = 'accept';
        await page.click('#clear');
        assert.equal(await page.text('#notes'), '');
      },
    },
    say_nothing: {
      async check({ call, page }) {
        assert.equal(await call(), null);
        await page.eval(() => window.remove());
        await page.waitFor(async () => {
          const names = typeof ToolSource === 'function'
            ? window.__webmcpSource.tools.map((t) => t.name)
            : (await document.modelContext.getTools()).map((t) => t.name);
          return names.includes('search_notes') && !names.includes('say_nothing');
        });
      },
    },
    search_notes: {
      at: '/#/search',
      async check({ call, page }) {
        assert.deepEqual(await call({ text: 'Mi' }), { shown: 1 });
        assert.equal(await page.url(), '/#/search');
        assert.equal(await page.text('#notes'), 'Milk');
      },
    },
    send_note: {
      async check({ start, page }) {
        const { result } = await start({ to: 'Ada' });
        await page.waitFor(() => document.querySelector('[name=to]').value === 'Ada');
        await page.navigates(() => page.click('#send button'));
        assert.equal(await result(), null);
        assert.equal(await page.url(), '/sent?to=Ada');
      },
    },
  },
};
