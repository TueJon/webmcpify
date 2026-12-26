# Checking tools in a real Chrome

`scripts/check.mjs` starts Chrome with an empty profile, opens the page, calls the
tools the way an agent does and stops at the first thing that is wrong in each check.

```js
// webmcp.check.mjs
import assert from 'node:assert/strict';

export default {
  url: 'http://localhost:5173',          // or --url

  // Optional, runs once: log in with a test account.
  async setup(page) {
    await page.goto('/login');
    await page.fill('#email', 'test@example.test');
    await page.fill('#password', process.env.TEST_PASSWORD);
    await page.navigates(() => page.click('button[type=submit]'));
  },

  tools: {
    add_task: {
      at: '/',                           // page to open first, default /. Or a function: () => path
      async check({ call, fails, page }) {
        const before = await page.text('#tasks');
        const { id } = await call({ name: 'Buy milk' });
        assert(!before.includes('Buy milk'));
        assert.match(await page.text('#tasks'), /Buy milk/);   // visible in the page
        assert.match(await fails({ name: '' }), /name/i);      // refused, with a reason
        await page.click(`[data-id="${id}"] .delete`);         // clean up
      },
    },
  },
};
```

| For a tool | |
|---|---|
| `call(input)` | Calls it and returns the result. A tool that fails fails the check. Returns `null` if the call led to another page. |
| `fails(input)` | Calls it, expects an error and returns the message. |
| `start(input)` | For forms that wait for a person: fills in the form and returns at once. Click the button, then `await result()`. |
| `find()` | Name, description and input schema as the browser reports them. |

| For the page | |
|---|---|
| `goto(path)`, `url()`, `text(selector)` | |
| `click(selector)`, `fill(selector, text)` | Real mouse and keyboard input. |
| `navigates(action)` | Runs an action that loads another page and waits for it. |
| `eval(function, ...args)` | Runs a function in the page. |
| `waitFor(function, ...args)` | Repeats it for up to 5 seconds until it returns something. |
| `dialogs = 'accept'` | Accept `confirm()`. They are dismissed by default, and the setting is reset for each tool. |

The tool must be registered on the page `at`, before `check` starts. If the address is
only known after `setup` created something, use a function: ``at: () => `/${id}/edit` ``.
Paths start at the host: with the app under `/shop/`, write `/shop/orders`.

The script also fails if a check never calls its tool, if a page registers a tool that has
no check, or if the page throws a script error. It never repeats a call.

`setup` also runs with `--plain`, but the checks do not. If it creates records, use a
database you can throw away, and do so after a failed run as well.

## A form that waits for a person

```js
const { result } = await start({ title: 'Test', body: 'Text' });
await page.waitFor(() => document.querySelector('#title').value === 'Test');
await page.navigates(() => page.click('form [type=submit]'));
assert.match(await page.text(), /Test/);
```

Such a call stays open until someone presses the button, also when the input is
incomplete. So do not use `fails` here. Test the refusal by clicking and looking at
the form: `page.eval(() => document.querySelector('form').checkValidity())`.

## What a check should prove

- **Look at the page, not only at the result.** A tool can answer "done" while the
  list on screen is unchanged.
- **For changes on the server, load the page again** and check that the change is
  there and that the neighbouring record is not touched.
- If a run was interrupted halfway, look at the test data before you run it again.

## Both generations of the API

Without options the installed Chrome is tested as visitors have it, with the flag
for WebMCP switched on. `--next` also switches on `window.toolManager`. For that,
download Chrome for Testing 162 or newer from
<https://googlechromelabs.github.io/chrome-for-testing/> and set `CHROME_PATH`.
Worth doing once per app, if the user is fine with the download.

## When something fails

| Message | Usual cause |
|---|---|
| `This page has no WebMCP` | Neither https nor localhost, or an old Chrome (the script is tested from 156) |
| `Not registered here` | Script not loaded on this page, wrong `at`, user not logged in, or an error in the console: run with `--headed` |
| `Duplicate tool name` in the console | Two modules register the same name, or a view registers again without having removed its tools |
| `No result after 15 s` | The form waits for a click (`start`), or `execute` waits for something that never happens |
| Result right, page unchanged | `execute` changes data past the state the interface shows |
| Works once, then stale data | `execute` holds on to old state: see React in `patterns.md` |

Repair the tool, not the check. If the approved description, input or effect has to
change, ask the user again. If the same thing fails three times, stop and report it.
