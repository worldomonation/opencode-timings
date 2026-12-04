# opencode-timings

A tiny [OpenCode](https://opencode.ai) **TUI sidebar** plugin that shows
per-session timing — elapsed assistant-step time, overall session wall-clock,
and model token usage.

It renders into the same right-hand sidebar as the Quota / MCP / LSP / Todo /
Files panels, reading the session's messages through OpenCode V2's client and
reactive TUI state. Nothing is ever injected into the message stream, so there
is **zero context-window pollution**.

![The Timing panel in OpenCode's sidebar — api/wall 34%, api 19s · wall 56s, turns 5 · avg 4s, slowest 6s — sitting between the built-in Quota and LSP sections](https://raw.githubusercontent.com/foae/opencode-timings/main/opencode-timings-screenshot.png)

```
Timing
api/wall ██████░░ 78%
api 31s · wall 40s
turns 4 · avg 8s
slowest 19s
tok/s avg 43 · last 51
tok in 1.2M · out 45k
per-turn ▄█▂▂
speed ▂▄█▆
```

Every row names itself, so there are no unlabeled numbers or glyphs to decode.

## Metrics

| Row        | Meaning |
|------------|---------|
| `api/wall` | How much of wall-clock was elapsed assistant-step time, as a bar gauge and percent. |
| `api`      | Total elapsed assistant-step time — the sum of `time.completed − time.created` over completed assistant messages. It includes tool execution and waits inside the step; it is not model-only inference time. |
| `wall`     | Span from the first to the last user or assistant message timestamp. Includes time you spend reading/typing between steps; V2 control records are excluded. |
| `turns`    | Number of completed assistant messages/steps, plus the average step duration. |
| `slowest`  | The single slowest completed assistant step. |
| `tok/s`    | Generated tokens (output + reasoning) over `api` time — `avg` across the session, `last` for the most recent completed step. |
| `tok in` / `out` | Total tokens the model read (input + cache read/write) vs generated (output + reasoning), across completed steps. |
| `per-turn` | Sparkline of each recent assistant-step duration. |
| `speed`    | Sparkline of each recent assistant-step tok/s. |

The panel is always shown; before the first completed assistant step its values read zero.

A note on honesty: no metric reads the clock — everything derives from message
timestamps, so idling between steps (or leaving a session open) moves only
`wall` and the `api/wall` ratio, which exist precisely to show that contrast.
The one thing timestamps can't separate is time *inside* a step: a step's span
(`completed − created`) includes tool execution and any wait on you (permission
prompts, questions), so on such steps `api` reads high and `tok/s` reads low —
it's the *effective* speed you experienced, not the model's raw decode speed.

The panel fetches every page of a session's history so totals include older
steps, then merges that history with the TUI's live message cache. If history
cannot be fetched, the panel says `history unavailable` and does not show
partial values as complete.

## Install

Add it to the `plugins` array of OpenCode V2's global CLI config
(`~/.config/opencode/cli.json`). TUI plugins are configured here when they are
TUI-only packages:

```jsonc
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": ["@foae/opencode-timings@latest"]
}
```

OpenCode installs the plugin and its dependencies with Bun at startup. Open a
session sidebar to see the `Timing` panel. V2 watches config changes, so a
restart is not normally needed.

You can also pin a version, e.g. `@foae/opencode-timings@0.1.2`.

## Configuration

Pass options with V2's object form in `cli.json`:

```jsonc
{
  "$schema": "https://opencode.ai/v2/cli.json",
  "plugins": [
    {
      "package": "@foae/opencode-timings@latest",
      "options": {
        "mode": "fancy",
        "fields": {
          "ratio": true, "api": true, "wall": true, "turns": true, "avg": true, "slow": true,
          "tps": true, "lastTps": true, "tokIn": true, "tokOut": true,
          "sparkline": true, "speedline": true
        }
      }
    }
  ]
}
```

| Option   | Values | Default | Meaning |
|----------|--------|---------|---------|
| `mode`   | `"fancy"` \| `"simple"` | `"fancy"` | `fancy` draws the gauge bar on the `api/wall` row and adds the two sparklines; `simple` is the same rows without the bar or sparklines. |
| `fields` | object of booleans | all `true` | Each toggles exactly one value: `ratio` (the `api/wall` gauge + percent), `api`, `wall`, `turns`, `avg`, `slow`, `tps` (session-average tok/s), `lastTps` (latest step's tok/s), `tokIn`, `tokOut`, `sparkline` (per-step durations), `speedline` (per-step tok/s) — the last two are fancy-only. Values that share a line drop out individually. |

With no options (a plain `"@foae/opencode-timings@latest"` string), it defaults to `fancy` mode with all fields shown.

## Requirements

- OpenCode V2 with the TUI plugin API.

## Development

Built and run with [Bun](https://bun.sh).

- `src/timing.ts` — pure timing math, formatting, and config parsing (no JSX), unit-tested.
- `src/tui.tsx` — the SolidJS sidebar component and V2 slot registration/history fetch.

```sh
bun install
bun run typecheck   # tsc --noEmit
bun test            # unit tests for the pure logic in src/timing.ts
```

The package exports `src/tui.tsx` directly; OpenCode V2's TUI runtime compiles
plugin TSX using its Solid transform. `@opencode/plugin` is a runtime dependency;
the OpenTUI packages and `solid-js` are peer dependencies so the plugin shares
the host's renderer and reactive runtime.

## License

MIT — see [LICENSE](./LICENSE).
