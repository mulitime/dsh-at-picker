/**
 * Host half of dsh-at-picker.
 *
 * `AtFilePickerService` is a TypertRemoteService: cordis loads the class as a
 * plugin row, the `@Remote` decorator exports `listWorkspace` on the wire, and
 * the hand-maintained `src/typert.host.ts` contribution (auto-discovered by the
 * typert-loader through the package's `./typert` export) registers the schema.
 *
 * Read-only: every path is clamped to the session workspace root.
 *
 * Note: the cordis Context augmentations for `sandboxPolicy`/`fs`/`sessions`
 * live in the @deepseek-ai service packages, so this standalone build types
 * them structurally (see HostServices) instead of importing the augmentations.
 */
import { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { FsDirEntry, FsTarget } from '@deepseek-ai/dsh-fs'
import type { AtpEntry, AtpListRequest, AtpListResult } from './types.js'

/** Structural view of the host services this service uses. */
type HostServices = {
  sandboxPolicy: {
    workspaceRoot: string
    resolve(request: { session?: unknown }): { workspaceRoot: string }
  }
  fs: {
    resolve(path: string): Promise<FsTarget>
    listDir(target: FsTarget, signal?: AbortSignal): Promise<readonly FsDirEntry[]>
  }
  sessions: {
    get(id: string): { header?: { cwd?: string } } | undefined
  }
}

const sepOf = (root: string): '/' | '\\' => (root.includes('\\') ? '\\' : '/')
const joinSeg = (base: string, seg: string, sep: string): string =>
  base + (base.endsWith(sep) ? '' : sep) + seg
const norm = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '')
const toRel = (root: string, abs: string): string => {
  const r = norm(root)
  let a = norm(abs)
  if (a === r) return ''
  if (a.startsWith(r + '/')) a = a.slice(r.length + 1)
  return a
}
const msg = (e: unknown): string => String((e as Error)?.message ?? e)

/** Directories skipped during deep search (hidden dirs are always skipped too). */
const SKIP_DIRS = new Set([
  '.git',
  '.svn',
  'node_modules',
  'dist',
  'build',
  'out',
  '.next',
  '__pycache__',
  'target',
  'venv',
  '.venv',
])

/** Caps that keep one menu query bounded. */
const RESULT_CAP = 50
const MAX_DIRS_SCANNED = 300

/** Workspace file/folder search backing the composer '@' picker (group 'file'). */
export class AtFilePickerService extends TypertRemoteService {
  static inject = ['sandboxPolicy', 'fs', 'sessions']

  constructor(ctx: Context) {
    super(ctx, 'atFilePicker')
  }

  /**
   * Search/list the session workspace.
   *
   * Query grammar (Codex-style deep search):
   * - `@`           → list the workspace root level (immediate children).
   * - `@abc`        → recursive search: every file/folder whose workspace-relative
   *                   path contains `abc` (case-insensitive substring), anywhere
   *                   under the root.
   * - `@dir/abc`    → same, but scoped under `dir/`.
   * - `@dir/`       → recursive listing of everything under `dir/`.
   */
  @Remote('listWorkspace')
  async listWorkspace(request: AtpListRequest): Promise<AtpListResult> {
    const { query, sessionId } = request
    const services = this.ctx as unknown as HostServices

    // The session cwd IS the workspace boundary; the static service root is
    // only a fallback for agentless calls.
    let session: { header?: { cwd?: string } } | undefined
    try {
      session = sessionId ? services.sessions.get(sessionId) : undefined
    } catch {
      session = undefined
    }
    let root = ''
    try {
      root = String(services.sandboxPolicy.resolve({ session }).workspaceRoot || '')
    } catch {
      root = String(services.sandboxPolicy.workspaceRoot || '')
    }
    if (!root) return { ok: false, error: 'no workspace root' }

    const sep = sepOf(root)
    const q = String(query || '')
    const parts = q.split('/')
    const dirSegs = q.endsWith('/') ? parts : parts.slice(0, -1)
    const filter = q.endsWith('/') ? '' : parts[parts.length - 1]
    let scope = root
    for (const seg of dirSegs) {
      if (seg.length === 0 || seg === '.' || seg === '..') continue
      scope = joinSeg(scope, seg, sep)
    }
    if (norm(scope) !== norm(root) && !norm(scope).startsWith(norm(root) + '/')) {
      return { ok: false, error: 'outside workspace' }
    }

    const scanDir = async (dir: string): Promise<readonly FsDirEntry[] | null> => {
      try {
        const target: FsTarget = await services.fs.resolve(dir)
        return await services.fs.listDir(target)
      } catch {
        return null
      }
    }

    const out: AtpEntry[] = []
    const push = (name: string, rel: string, isDir: boolean): boolean => {
      if (filter && !rel.toLowerCase().includes(filter.toLowerCase())) return false
      out.push({ name, rel, isDir })
      return true
    }

    if (q === '') {
      // Empty query: one shallow level, so the menu is a manageable starting point.
      const entries = await scanDir(root)
      if (entries) {
        for (const entry of entries) {
          if (entry.type === 'other') continue
          if (entry.name.startsWith('.')) continue
          if (entry.type === 'directory' && SKIP_DIRS.has(entry.name)) continue
          push(entry.name, toRel(root, joinSeg(root, entry.name, sep)), entry.type === 'directory')
          if (out.length >= RESULT_CAP) break
        }
      }
    } else {
      // Deep search: breadth-first walk under `scope`, matching the relative path.
      const queue: string[] = [scope]
      let scanned = 0
      while (queue.length > 0 && scanned < MAX_DIRS_SCANNED && out.length < RESULT_CAP) {
        const dir = queue.shift()!
        scanned += 1
        const entries = await scanDir(dir)
        if (!entries) continue
        for (const entry of entries) {
          if (entry.type === 'other') continue
          if (entry.name.startsWith('.')) continue
          const rel = toRel(root, joinSeg(dir, entry.name, sep))
          const isDir = entry.type === 'directory'
          if (isDir) {
            if (SKIP_DIRS.has(entry.name)) continue
            queue.push(joinSeg(dir, entry.name, sep))
          }
          push(entry.name, rel, isDir)
          if (out.length >= RESULT_CAP) break
        }
      }
    }

    out.sort((a, b) => (a.isDir === b.isDir ? a.rel.localeCompare(b.rel) : a.isDir ? -1 : 1))
    return { ok: true, root, dir: scope, count: out.length, entries: out.slice(0, RESULT_CAP) }
  }
}

export default AtFilePickerService
