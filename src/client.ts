/**
 * Browser half of dsh-at-picker.
 *
 * Mounts the `atFilePicker` Remote namespace (`ctx.remote.$mount`), then
 * registers a trigger source on the official inputTriggers pipeline so the
 * composer's '@' menu gains a 'file' group. Selecting a candidate inserts a
 * **reference chip** (Codex-style): the draft holds a U+FFFC placeholder
 * rendered as a labelled chip distinct from plain text; on submit the chip is
 * serialized back to the workspace-relative path through this source's codec.
 * No custom popup, keyboard handling, or DOM access needed.
 *
 * Visual note: the product chip is a fixed-size cell whose label is
 * `display:flex; justify-content:center` + `overflow:hidden` — long labels are
 * clipped from BOTH ends (a centered middle slice). We override the label box
 * to left-align with `text-overflow: ellipsis`, so long filenames read
 * `long-name…` instead of a clipped middle chunk. The override is scoped to
 * `[data-decoration="chip"]` and therefore also improves chips contributed by
 * other sources (cordis/subagent/skill) — remove the `chipCss` insert to
 * restore the product default.
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { InputTriggerSource } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import { TYPERT_REMOTE } from './typert.remote-client.ts'
import type { AtpEntry } from './types.ts'

/** Services required by the browser half. */
const inject = ['remote', 'inputTriggers']

/**
 * Chip label display within the PRODUCT cell (no widening, no overlap).
 *
 * The product chip is a fixed-size cell sized by a 1-character placeholder, so
 * any wider pill would either cover the following draft text or break the
 * textarea alignment. We keep the cell exactly as-is and instead:
 *   - left-align the label with `transform-origin: left center` (the product
 *     centers + hard-clips, showing a clipped middle slice; now the head shows
 *     and the ellipsis stays INSIDE the cell), and
 *   - shrink the label scale from the product's 0.72 to 0.55, so roughly 1.3×
 *     more characters fit in the same cell (the width is compensated with the
 *     same `1/scale` trick the product uses).
 *
 * `CHIP_LABEL_SCALE` is tunable: lower = more characters (smaller text), higher
 * = bigger text (fewer characters). The override targets `[data-decoration=
 * "chip"] > span`, so it also affects chips from other sources — remove the
 * `chipCss` insert to restore the product default.
 */
const CHIP_LABEL_SCALE = 0.6
const CHIP_LABEL_PADDING_LEFT = 6
const chipCss = `
[data-decoration="chip"] > span {
  display: block;
  left: 0;
  transform: translateY(-50%) scale(${CHIP_LABEL_SCALE});
  transform-origin: left center;
  width: calc(${(100 / CHIP_LABEL_SCALE).toFixed(3)}% - ${10 + CHIP_LABEL_PADDING_LEFT}px);
  padding-left: ${CHIP_LABEL_PADDING_LEFT}px;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
`

async function apply(ctx: ClientContext) {
  const disposers: Array<() => void> = []
  try {
    // 1. Make `ctx.remote.atFilePicker.listWorkspace` available on this client.
    disposers.push(await ctx.remote.$mount(TYPERT_REMOTE))

    // 2. Improve the chip label rendering (styles builtin when present).
    const stylesApi = (globalThis as { styles?: { insert(css: string): () => void } }).styles
    if (stylesApi !== undefined) disposers.push(stylesApi.insert(chipCss))

    // 3. Register the '@' file group (joins the existing cordis/subagent groups).
    const inputTriggers = ctx.get('inputTriggers')
    if (inputTriggers !== undefined) {
      const source: InputTriggerSource = {
        trigger: '@',
        name: 'file',
        order: 10,
        candidates: async (session, req) => {
          try {
            const res = await ctx.remote.atFilePicker.listWorkspace({
              query: req.query,
              sessionId: session.sessionId,
            })
            if (!res.ok) return []
            return res.value.entries.map((entry: AtpEntry) => ({
              name: entry.name,
              description: entry.rel || entry.name,
              icon: entry.isDir ? '📁' : '📄',
            }))
          } catch {
            return []
          }
        },
        onPick: ({ candidate }) => {
          const rel = candidate.description ?? candidate.name
          return {
            insert: {
              // source == this trigger source's name: the submit serializer looks
              // the codec up by this key.
              source: 'file',
              // ref is the workspace-relative path; serialize() turns it back
              // into that literal path when the message is sent.
              ref: rel,
              // The chip visual: the basename only (CSS ellipsis handles long
              // names); the full basename stays in the hover `title`.
              label: candidate.name,
              clipboardText: rel,
            },
          }
        },
        codec: {
          clipboardText: (ref: string) => ref,
          serialize: async (ref: string) => ref,
        },
      }
      disposers.push(inputTriggers.registerSource(source))
    }
  } catch (error) {
    for (const dispose of disposers) dispose()
    throw error
  }
  return () => {
    for (const dispose of disposers) dispose()
  }
}

export { apply, inject }
