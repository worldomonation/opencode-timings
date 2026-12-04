# opencode-timings

Guidance for contributors working in this repository.

## What this is

An [OpenCode V2](https://opencode.ai) TUI plugin published as
`@foae/opencode-timings`. It adds a Timing panel to the session sidebar. It
reads session history and live TUI state, and must never add content to the
conversation or model context.

## Commands

- `bun run typecheck` — type-checks `src` and `test`.
- `bun test` — runs the unit tests. Use `bun test test/timing.test.ts` or
  `bun test test/messages.test.ts` to run one file.
- `bun run prepublishOnly` — runs typecheck and tests before publishing.

## Source layout

- `src/timing.ts` contains the pure metrics, formatting, row-building, and
  options-parsing logic. Keep logic here when it can be tested without the TUI.
- `src/messages.ts` fetches every page of a session transcript, handles
  cancellation and repeated cursors, and merges history with cached messages.
- `src/tui.tsx` defines the V2 plugin with `Plugin.define`, registers the
  sidebar slot, and connects history loading to the reactive TUI message cache.
- `test/timing.test.ts` tests metrics and display rows;
  `test/messages.test.ts` tests pagination and cache merging.

## Behavior to preserve

- Load the complete paginated transcript before displaying totals. The reactive
  cache may contain only the newest page, so it must not be presented as a
  complete history on its own. Show a loading or unavailable label instead.
- Merge cached messages over history by message ID so live updates replace
  older versions. Abort an in-flight history load when the active session
  changes. Refresh the history after a committed session revert.
- Only completed assistant messages contribute assistant-step duration and
  token totals. User and assistant message timestamps define the wall span;
  V2 control records such as idle markers and model switches do not.
- Do not inject messages, tools, or other content into the model conversation.

## V2 plugin configuration and packaging

TUI-only plugins are configured in OpenCode's global `cli.json` using the V2
`plugins` setting. Options use the object form:

```jsonc
{
  "plugins": [
    {
      "package": "@foae/opencode-timings@latest",
      "options": { "mode": "simple" }
    }
  ]
}
```

`package.json` exports `src/tui.tsx` directly for V2's TUI plugin loader. Keep
the TUI implementation compatible with the host-provided Solid/OpenTUI
runtime; those packages are peer dependencies. `@opencode/plugin` is a runtime
dependency, while `@opencode/client` is used for types and stays a development
dependency.

When changing displayed rows, keep the `src/tui.tsx` header comment,
`src/timing.ts` metric documentation, and README metrics table aligned.
