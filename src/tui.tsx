/** @jsxImportSource @opentui/solid */
/**
 * OpenCode V2 TUI plugin that shows complete, per-session timing in the sidebar.
 * Messages are fetched from the documented paginated client API, then merged
 * with the TUI's reactive message cache for prompt live updates. Nothing is
 * added to the session or model context.
 *
 * Fancy layout — every value names itself, all rows in the muted tone:
 *
 *   Timing
 *   api/wall ██████░░ 78%      gauge: assistant-step time as a share of wall time
 *   api 31s · wall 40s          the two raw times behind that ratio
 *   turns 4 · avg 8s            completed assistant steps and their average
 *   slowest 19s                 the single slowest assistant step
 *   tok/s avg 43 · last 51      generation speed: session average and latest step
 *   tok in 1.2M · out 45k       tokens the model read vs generated
 *   per-turn ▄█▂▂               sparkline of each recent step's duration
 *   speed ▂▄█▆                  sparkline of each recent step's tok/s
 *
 * Pass plugin options in `cli.json` using the V2 object form:
 *
 *   "plugins": [{ "package": "@foae/opencode-timings@latest", "options": { "mode": "simple" } }]
 *
 * Fancy mode draws the gauge and sparklines; simple mode omits them. The panel
 * is always shown, with zeros before the first completed assistant step.
 */
import { Plugin } from "@opencode/plugin/tui"
import type { SessionMessageInfo } from "@opencode/client"
import type { Context } from "@opencode/plugin/tui/plugin"
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { buildRows, computeTiming, EMPTY, parseConfig, type Fields, type Mode } from "./timing.ts"
import { loadMessageHistory, mergeMessages } from "./messages.ts"

const id = "opencode-timings"

function SidebarTimingView(props: {
  context: Context
  sessionID: () => string
  mode: Mode
  fields: Fields
}) {
  const { context } = props
  const [reload, setReload] = createSignal(0)
  const [history, setHistory] = createSignal<{
    sessionID: string
    messages: SessionMessageInfo[]
    status: "loading" | "ready" | "error"
  }>({ sessionID: "", messages: [], status: "loading" })

  const unsubscribeRevert = context.data.on("session.revert.committed", (event) => {
    if (event.data.sessionID === props.sessionID()) setReload((value) => value + 1)
  })
  onCleanup(unsubscribeRevert)

  // Fetch every page on session switch. V2's cached message list is reactive
  // but initially only has its newest page, which would undercount long turns.
  createEffect(() => {
    const sessionID = props.sessionID()
    reload()
    const controller = new AbortController()
    // Do not display the TUI cache alone while history is loading: it may hold
    // only the newest page, which would make totals look complete when they
    // are not. Reverts also need a fresh snapshot without removed messages.
    setHistory({ sessionID, messages: [], status: "loading" })

    void (async () => {
      try {
        const messages = await loadMessageHistory(
          sessionID,
          (input, options) => context.client.message.list(input, options),
          controller.signal,
        )
        if (messages && !controller.signal.aborted) setHistory({ sessionID, messages, status: "ready" })
      } catch (error) {
        if (!controller.signal.aborted) setHistory({ sessionID, messages: [], status: "error" })
      }
    })()

    onCleanup(() => controller.abort())
  })

  // Read the session ID accessor every time so a mounted slot follows session
  // switches. The store contributes current streaming/completion updates while
  // the paginated read contributes the rest of the transcript.
  const timing = createMemo(() => {
    try {
      const sessionID = props.sessionID()
      const current = history()
      if (current.sessionID !== sessionID || current.status !== "ready") return EMPTY
      const cached = context.data.session.message.list(sessionID)
      return computeTiming(mergeMessages(current.messages, cached))
    } catch {
      return EMPTY
    }
  })

  const rows = createMemo(() =>
    history().status === "ready" ? buildRows(timing(), props.mode, props.fields) : [],
  )

  return (
    <box gap={0}>
      <text fg={context.theme.text.base}>
        <b>Timing</b>
      </text>
      <box gap={0}>
        <For each={rows()}>
          {(row) => (
            <text fg={context.theme.text.muted} wrapMode="none">
              {row || " "}
            </text>
          )}
        </For>
        <Show when={history().sessionID === props.sessionID() && history().status === "loading"}>
          <text fg={context.theme.text.muted} wrapMode="none">
            loading history…
          </text>
        </Show>
        <Show when={history().sessionID === props.sessionID() && history().status === "error"}>
          <text fg={context.theme.text.muted} wrapMode="none">
            history unavailable
          </text>
        </Show>
      </box>
    </box>
  )
}

export default Plugin.define({
  id,
  setup(context) {
    const { mode, fields } = parseConfig(context.options)
    return context.ui.slot({
      prepend: "sidebar.content",
      render: (input) => (
        <SidebarTimingView
          context={context}
          sessionID={() => input.sessionID}
          mode={mode}
          fields={fields}
        />
      ),
    })
  },
})
