# Patterns

## Contents
- [Forms](#forms) · [Server-rendered pages](#server-rendered-pages) · [React](#react) ·
  [Other frameworks](#other-frameworks) · [Navigation](#navigation) ·
  [Users and roles](#users-and-roles) · [Slow start](#slow-start) ·
  [Content Security Policy and iframes](#content-security-policy-and-iframes) ·
  [Coming from version 0.7 or older](#coming-from-version-07-or-older)

## Forms

A real `<form>` becomes a tool through attributes. No JavaScript needed:

```html
<form method="post" action="/contact"
      toolname="write_message"
      tooldescription="Fills in the contact form. The user sends it with the button.">
  <label for="email">E-mail</label>
  <input id="email" name="email" type="email" required
         toolparamdescription="Address for the reply">
  <button>Send</button>
</form>
```

- Chrome derives the parameters from the fields: `name`, `type`, `required`, options.
  Without `toolparamdescription` it uses the label.
- Without `toolautosubmit` the agent only fills in the form, and a person presses
  the button. That is right for everything that changes something. Add
  `toolautosubmit` only to forms that search or filter.
- If the page handles `submit` itself, it has to answer the agent. Pass a promise:

  ```js
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const sent = send(new FormData(form));             // as before
    if (event.agentInvoked) event.respondWith(sent.then(() => 'Message sent.'));
  });
  ```
- Fields the agent leaves out keep their value. A form without fields works too: the
  person presses its button.
- Attributes carry no effect hints. Say in the description that the user confirms.
- Forms are a Chrome feature, described in an explainer and not in the draft itself.
- React needs `templates/webmcp-jsx.d.ts` in TypeScript projects. In React,
  `agentInvoked` is on `event.nativeEvent`.
- Do not use attributes on controlled inputs (`value={state}`), and never add a form only to get a tool.

## Server-rendered pages

Every page load starts from zero, so register per page: only the pages that show
the list load the script with the list tools. Read what is on the page from the
page. If a tool needs an id or a link that is not in the page, add that one value in the
template as a `data-` attribute, escaped by the template engine. Never put whole records
there, and nothing the user could not see on screen. Do not add an endpoint for it.

## React

Register in an effect and call the handlers the interface uses. They change on every
render, so reach them through a ref, or the tools see old state:

```jsx
function useTools(handlers) {
  const latest = useRef(handlers);
  useEffect(() => { latest.current = handlers; });
  useEffect(() => registerTools([{
    name: 'add_task',
    naturalLanguageProperties: { /* … */ },
    async execute({ name }) {
      const text = name.trim();
      if (!text) throw new Error('The name must not be empty.');
      flushSync(() => latest.current.addTask(text));   // from react-dom: rendered when it returns
      return { tasks: latest.current.tasks.length };
    },
  }]), []);
}
```

- The return value of `registerTools` removes the tools, so the effect can return it
  directly. Strict Mode, which runs effects twice, is fine.
- If the handler works asynchronously, wait for it first, then for the screen:
  `await save(); await new Promise(requestAnimationFrame);`
- An input with `defaultValue` or `defaultChecked` ignores later state. There a tool
  has to use the control itself (`element.click()`), or the page shows the old value. If
  the control is not on screen at the moment, call the handler.

In TypeScript, name the type of the input. The runtime has checked it by then:
`execute({ name }: { name: string }) { … }`

## Other frameworks

- **Vue**: register in `onMounted`, remove in `onUnmounted`, `await nextTick()` before returning.
- **Svelte**: `onMount(() => registerTools([...]))`, `await tick()`. The function must not be `async`.
- **Angular**: remove through `DestroyRef`. Angular has its own experimental WebMCP
  support; if the app uses it, stay with it.
- **No framework**: one `<script type="module">` is enough.
- **Hot reload** runs a module again. If tools are registered at module level:
  `import.meta.hot?.dispose(remove)`.
- **Server-side rendering**: register only in the browser, after hydration.

Tools for the whole app are registered once at the start. Register per view only what
makes no sense elsewhere.

## Navigation

A call that leaves the page loses its result. Return first, then go:

```js
execute({ id }) {
  setTimeout(() => router.push(`/orders/${id}`));
  return { opening: `/orders/${id}` };
}
```

A form that leads to another page returns `null` to the agent. That is normal.

## Users and roles

Register only what the logged-in user can do in the interface. After login, logout or
a change of role, call the function that removes the tools and register the new
set. This is for clarity only. The server checks permissions as before.

## Slow start

The runtime tells the browser to wait while it registers (`waitForToolsUntil`,
Chrome 160 and newer). If you load something before you can register, pass that promise
yourself: `(window.toolManager ?? document.modelContext)?.waitForToolsUntil?.(loading)`.

## Content Security Policy and iframes

Under a strict policy the script must be a file, not inline. Tools in an iframe from
another origin need consent on both sides, and the details differ between Chrome
versions. The runtime does not cover that. Read the draft, and ask the user first.

## Coming from version 0.7 or older

1. Take tools with status `approved`, `integrated` or `verified` from
   `.webmcpify/manifest.json` into `WEBMCP.md`. The approvals stay valid if
   nothing about the tool changes.
2. Replace `webmcpify.ts`/`.js` and convert the tools: `title`, `description`,
   `inputSchema`, `outputSchema` and `annotations` move into
   `naturalLanguageProperties`; `outputSchema` becomes mandatory (`{}`).

   | old | new |
   |---|---|
   | `readOnlyHint: true` | `effectHint: 'none'` |
   | `consequentialHint: true` | `effectHint: 'consequential'` |
   | neither, changes something | `effectHint: 'modifies'` |
   | `untrustedContentHint: true` | `outputTrustHint: 'untrusted'` |
   | `createToolScope(key, tools)` | `registerTools(tools)` |
   | returned `"ERROR: …"` | `throw new Error('…')` |

   `dispatchAndWait` and `singleFlight` are gone. Call the handler directly, or move
   the old function into the app if it depends on it.
3. Turn the old Playwright spec into `webmcp.check.mjs`, unless the user wants to keep it.
4. Ask the user whether `.webmcpify/` can go.
