/**
 * Client typert contribution for dsh-at-picker.
 *
 * Mirrors `@deepseek-ai/dsh-typert-generator` output; the browser half mounts
 * this via `ctx.remote.$mount(TYPERT_REMOTE)` so `ctx.remote.atFilePicker`
 * resolves on the wire. The module augmentation at the bottom types the
 * namespace for the client bundle.
 */
import { z } from 'zod'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { AtpListRequest, AtpListResult } from './types.ts'

const dsh_at_picker_atFilePicker_listWorkspace_parameter_0$schema = z.object({
  query: z.string().readonly(),
  sessionId: z.intersection(z.string(), z.unknown()).readonly(),
})

const dsh_at_picker_atFilePicker_listWorkspace_result$schema = z.union([
  z.object({
    ok: z.literal(true).readonly(),
    value: z.object({
      root: z.string().readonly(),
      dir: z.string().readonly(),
      count: z.number().readonly(),
      entries: z
        .array(
          z.object({
            name: z.string().readonly(),
            rel: z.string().readonly(),
            isDir: z.boolean().readonly(),
          }),
        )
        .readonly(),
    }).readonly(),
  }),
  z.object({
    ok: z.literal(false).readonly(),
    error: z.string().readonly(),
  }),
])

export const TYPERT_REMOTE = {
  package: 'dsh-at-picker',
  descriptors: [
    {
      id: 'dsh-at-picker#atFilePicker/listWorkspace',
      service: 'atFilePicker',
      namespace: 'atFilePicker',
      method: 'listWorkspace',
      invocation: { kind: 'direct' },
      parameters: [
        {
          name: 'request',
          wire: 'request',
          source: 'json',
          codec: {
            mode: 'strict',
            typeSymbol: 'dsh-at-picker/src/types#AtpListRequest',
            schema: dsh_at_picker_atFilePicker_listWorkspace_parameter_0$schema,
          },
        },
      ],
      result: {
        mode: 'strict',
        typeSymbol: 'dsh-at-picker/src/types#AtpListResult',
        schema: dsh_at_picker_atFilePicker_listWorkspace_result$schema,
      },
      sourceLocation: { file: 'src/index.ts', line: 1, column: 1 },
    },
  ],
}

export default TYPERT_REMOTE

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface TypertRemoteNamespace$617446696c655069636b6572 {
    listWorkspace: (request: AtpListRequest) => Promise<RemoteResult<AtpListResult>>
  }
  interface TypertRemoteMap {
    'atFilePicker/listWorkspace': (request: AtpListRequest) => Promise<RemoteResult<AtpListResult>>
  }
  interface TypertRemoteNamespaceMap {
    atFilePicker: TypertRemoteNamespace$617446696c655069636b6572
  }
}
