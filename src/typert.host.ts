/**
 * Host typert contribution for dsh-at-picker.
 *
 * Generated-style artifact mirroring `@deepseek-ai/dsh-typert-generator` output
 * (see packages like @deepseek-ai/dsh-message-feedback/lib/typert.host.js for
 * the canonical shape). The deployment's typert-loader auto-discovers it
 * through this package's `./typert` export and registers it on `ctx.typert`.
 * Once the generator is wired into the build, replace this file with its output.
 */
import { z } from 'zod'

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

export const TYPERT = {
  package: 'dsh-at-picker',
  face: 'host',
  schemas: [],
  invocations: [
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
  model: {
    services: [
      {
        key: 'atFilePicker',
        exportName: 'AtFilePickerService',
        members: [
          {
            kind: 'method',
            name: 'listWorkspace',
            signature:
              "@Remote('listWorkspace') async listWorkspace(request: AtpListRequest): Promise<AtpListResult>",
            summary: 'List one directory level of the session workspace.',
          },
        ],
        types: [
          {
            name: 'AtpEntry',
            declaration:
              'export interface AtpEntry { readonly name: string; readonly rel: string; readonly isDir: boolean }',
          },
          {
            name: 'AtpListRequest',
            declaration:
              'export interface AtpListRequest { readonly query: string; readonly sessionId: string }',
          },
          {
            name: 'AtpListResult',
            declaration:
              "export type AtpListResult = { readonly ok: true; readonly root: string; readonly dir: string; readonly count: number; readonly entries: readonly AtpEntry[] } | { readonly ok: false; readonly error: string }",
          },
        ],
      },
    ],
    events: [],
    objects: [],
  },
}
