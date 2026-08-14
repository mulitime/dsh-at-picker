/**
 * Self-contained build for dsh-at-picker (no DSH monorepo toolchain needed).
 *
 * Produces the official DSH package layout under lib/:
 *   - lib/index.js + lib/index.d.ts        Host plugin (tsc, standard decorators)
 *   - lib/types.js + lib/types.d.ts        shared wire types (tsc)
 *   - lib/typert.host.js + .d.ts           host typert contribution (tsc)
 *   - lib/client.js                        browser bundle (esbuild + __ModuleLoader__ wrapper)
 *   - lib/client.d.ts / lib/typert.remote-client.d.ts   hand-written stubs
 *
 * Type resolution for the @deepseek-ai peer packages points at the local DSH
 * deployment's node_modules (override with env DSH_NODE_MODULES).
 */
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const dshModules = process.env.DSH_NODE_MODULES || 'C:/Users/37975/.dsh/profiles/node_modules'
const watch = process.argv.includes('--watch')

const resolveTypes = (pkgDir, pkgName) => {
  try {
    const pj = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
    if (pj.types) return join(pkgDir, pj.types)
    const ex = pj.exports?.['.']
    const t = ex && typeof ex === 'object' && !Array.isArray(ex) ? ex.types : undefined
    if (t) return join(pkgDir, t)
  } catch {
    /* fall through */
  }
  throw new Error(`cannot resolve types for ${pkgName} under ${pkgDir}`)
}

const dshPkg = (name) => join(dshModules, '@deepseek-ai', name)
const paths = {
  '@deepseek-ai/cordis': [resolveTypes(dshPkg('cordis'), 'cordis')],
  '@deepseek-ai/dsh-typert-protocol': [resolveTypes(dshPkg('dsh-typert-protocol'), 'dsh-typert-protocol')],
  '@deepseek-ai/dsh-fs': [resolveTypes(dshPkg('dsh-fs'), 'dsh-fs')],
  zod: [resolveTypes(join(dshModules, 'zod'), 'zod')],
}

const tsconfig = {
  compilerOptions: {
    target: 'ES2022',
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    lib: ['ES2022', 'DOM'],
    strict: true,
    skipLibCheck: true,
    experimentalDecorators: false,
    useDefineForClassFields: true,
    declaration: true,
    outDir: 'lib',
    rootDir: 'src',
    paths,
  },
  include: ['src/index.ts', 'src/types.ts', 'src/typert.host.ts'],
}

const clientDts = `/**
 * Browser half of dsh-at-picker (bundled; types hand-maintained).
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
export declare const inject: string[]
export declare function apply(ctx: ClientContext): Promise<() => void>
`

const remoteClientDts = `/* Client typert contribution for dsh-at-picker (bundled; types hand-maintained). */
import type { RemoteResult, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type { AtpListRequest, AtpListResult } from './types.js'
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
export declare const TYPERT_REMOTE: TypertRemoteContribution
export default TYPERT_REMOTE
`

function build() {
  rmSync(join(root, 'lib'), { recursive: true, force: true })
  mkdirSync(join(root, 'lib'), { recursive: true })
  mkdirSync(join(root, '.build'), { recursive: true })

  // 1. Host + types + host typert via tsc (standard decorators preserved).
  writeFileSync(join(root, 'tsconfig.build.json'), JSON.stringify(tsconfig, null, 2))
  execSync('node node_modules/typescript/bin/tsc -p tsconfig.build.json', { cwd: root, stdio: 'inherit' })

  // 2. Browser bundle via esbuild, wrapped in the DSH __ModuleLoader__ format.
  //    The esbuild temp output lives OUTSIDE lib/ (.build/, gitignored and not
  //    in the npm "files" allow-list) so it can never leak into the tarball.
  execSync(
    'node node_modules/esbuild/bin/esbuild src/client.ts --bundle --format=cjs --platform=browser --outfile=.build/client.bundle.js',
    { cwd: root, stdio: 'inherit' },
  )
  const bundle = readFileSync(join(root, '.build/client.bundle.js'), 'utf8')
  const wrapped = `window.__ModuleLoader__.load({\n  id: "dsh-at-picker",\n  factory: (require) => {\n    var module = { exports: {} };\n    var exports = module.exports;\n    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });\n${bundle}\n    return module.exports;\n  }\n});\n`
  writeFileSync(join(root, 'lib/client.js'), wrapped)

  // 3. Hand-maintained stubs for the bundled entries.
  writeFileSync(join(root, 'lib/client.d.ts'), clientDts)
  writeFileSync(join(root, 'lib/typert.remote-client.d.ts'), remoteClientDts)

  console.log('build ok → lib/')
  console.log('  lib/index.js (host) · lib/client.js (browser) · lib/typert.host.js · lib/typert.remote-client.js')
}

build()

if (watch) {
  const srcDir = join(root, 'src')
  const targets = new Set([srcDir, join(root, 'package.json'), join(root, 'build.mjs')])
  console.log('watching src/ …')
  const fs = await import('node:fs')
  fs.watch(srcDir, { recursive: true }, () => {
    try {
      build()
    } catch (e) {
      console.error('rebuild failed:', e)
    }
  })
}
