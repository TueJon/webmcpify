# Two real runs

On 26 December 2026 a coding agent (Claude Sonnet 5.6) was given the skill and an app
it did not know. It was told where Chrome is, to keep a log, and at the approval step "approve
everything that follows your rules". That shortcut was for the test: in real use you approve
tools that change data on a server one by one. The patches are what it left behind, without the copied `webmcpify.js`.

| | [todo-react.patch](todo-react.patch) | [flaskr.patch](flaskr.patch) |
|---|---|---|
| App | [mdn/todo-react](https://github.com/mdn/todo-react) at `5318efd`, React, state in memory | [Flask tutorial blog](https://github.com/pallets/flask/tree/main/examples/tutorial) at `49943b5`, server-rendered, login, SQLite |
| Tools | `show_tasks`, `add_task`, `set_task_completed`, `rename_task` | `list_posts`, `create_post`, `update_post`, `delete_post` |
| How | registered in JavaScript | one in JavaScript, three forms through attributes |
| Left out | deleting, because the app can neither undo nor ask | login, registration |
| Changes to existing files | 11 lines added | 18 added, 7 removed |
| New code | 93 lines | 20 lines |
| Time until all tools passed | 2 minutes | 3 minutes |
| Tokens used by the agent | 63,000 | 70,000 |

Afterwards all eight tools were called again in Chrome 156.0.8078.47 and 159.0.8154.112
(`document.modelContext`) and in Chrome for Testing 162.0.8240.0 (`window.toolManager`).
All passed, as did the linter, the build and the 24 tests of the blog.

After the runs, by hand: the copied runtime was updated to the released one, a linter
exception that it had needed was removed, and `get at()` in the blog's checks became
the `at: () => …` that these runs led to.

**What this does not show:** no AI agent has used these tools on behalf of a person here. The checks
call them through the same browser API. Two small apps say little about large ones.

## Try it

```sh
git clone https://github.com/mdn/todo-react && cd todo-react
git checkout 5318efd && git apply /path/to/webmcpify/examples/todo-react.patch
cp /path/to/webmcpify/skills/webmcpify/templates/webmcpify.js src/
npm install
npx vite --port 3000 --strictPort
```

When it says `ready`, call the tools from a second terminal in the same folder:

```sh
node /path/to/webmcpify/skills/webmcpify/scripts/check.mjs webmcp.check.mjs
```

For the blog, apply the patch in `examples/tutorial` with `git apply --directory=examples/tutorial`
and copy `webmcpify.js` to `flaskr/static/`. Its checks create an account and posts, so use a fresh
database (`flask --app flaskr init-db`) and throw it away afterwards.

The patches change code of their projects and are under the licenses of those projects:
MPL 2.0 (todo-react) and BSD 3-Clause (Flask).
