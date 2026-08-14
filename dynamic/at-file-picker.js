/**
 * dsh-at-picker — 动态插件版 v3（已验证 ✅）
 *
 * 按 DSH cordis 动态插件格式编写：通过 cordis_define（host + client 两半）+
 * cordis_run 在任意会话中加载，无需构建。行为与本仓库 `src/` 下的静态包一致：
 *   - 输入 @ → 官方 inputTriggers 管线弹出 file 分组（与 cordis/subagent 共存）
 *   - 深度搜索：@abc 全工作区递归匹配相对路径（Codex 风格）
 *   - 空查询 @ → 列出工作区根一级
 *   - @dir/abc、@dir/ → 限定目录范围
 *   - 选中插入【引用 chip】（U+FFFC 占位，输入框内渲染为独立 chip，与普通文本区分）
 *   - submit 时 chip 序列化为工作区相对路径（codec.serialize）
 *
 * 注意：host 半使用动态插件专属的 harness.handle / host.call 私有 RPC；
 * 静态包（src/）改用 typert Remote（ctx.remote.$mount + AtFilePickerService）。
 */

// ───────────────────────── Host 半（node 进程） ─────────────────────────
const hostCode = `
const sepOf = (root) => (root.includes('\\\\') ? '\\\\' : '/')
const joinSeg = (base, seg, sep) => base + (base.endsWith(sep) ? '' : sep) + seg
const norm = (p) => String(p).replace(/\\\\/g, '/').replace(/\\/+$/, '')
const toRel = (root, abs) => {
  const r = norm(root)
  let a = norm(abs)
  if (a === r) return ''
  if (a.startsWith(r + '/')) a = a.slice(r.length + 1)
  return a
}
const msg = (e) => String((e && e.message) || e)
const SKIP_DIRS = new Set(['.git', '.svn', 'node_modules', 'dist', 'build', 'out', '.next', '__pycache__', 'target', 'venv', '.venv'])

const listWorkspace = async (ctx, query, sessionId) => {
  const sandboxPolicy = ctx.get('sandboxPolicy')
  const fs = ctx.get('fs')
  const sessions = ctx.get('sessions')
  if (sandboxPolicy === undefined || fs === undefined) {
    return { error: 'required service unavailable' }
  }
  let session
  try {
    session = sessionId && sessions !== undefined ? sessions.get(sessionId) : undefined
  } catch (e) {
    session = undefined
  }
  let root = ''
  try {
    root = String(sandboxPolicy.resolve({ session: session }).workspaceRoot || '')
  } catch (e) {
    root = String(sandboxPolicy.workspaceRoot || '')
  }
  if (!root) return { error: 'no workspace root' }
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
    return { error: 'outside workspace', root }
  }
  const scanDir = async (dir) => {
    try {
      const target = await fs.resolve(dir)
      return await fs.listDir(target)
    } catch (e) {
      return null
    }
  }
  const cap = 50
  const out = []
  if (q === '') {
    const entries = await scanDir(root)
    if (entries) {
      for (const entry of entries) {
        if (entry.type === 'other') continue
        if (entry.name.startsWith('.')) continue
        if (entry.type === 'directory' && SKIP_DIRS.has(entry.name)) continue
        out.push({ name: entry.name, rel: toRel(root, joinSeg(root, entry.name, sep)), isDir: entry.type === 'directory' })
        if (out.length >= cap) break
      }
    }
  } else {
    const queue = [scope]
    let scanned = 0
    const maxDirs = 300
    while (queue.length > 0 && scanned < maxDirs && out.length < cap) {
      const dir = queue.shift()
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
        if (filter && !rel.toLowerCase().includes(filter.toLowerCase())) continue
        out.push({ name: entry.name, rel, isDir })
        if (out.length >= cap) break
      }
    }
  }
  out.sort((a, b) => (a.isDir === b.isDir ? a.rel.localeCompare(b.rel) : a.isDir ? -1 : 1))
  return { root, dir: scope, count: out.length, entries: out.slice(0, cap) }
}

return {
  apply(ctx) {
    harness.handle('atp:list', async (args) => listWorkspace(ctx, args && args.query, args && args.sessionId))
  },
}
`

// ───────────────────────── Client 半（浏览器） ─────────────────────────
const clientCode = `
const chipCss = \`
/* 窄格子内优化：左对齐 + 左侧边距 + 省略号收进块内；字号 0.60。 */
[data-decoration="chip"] > span {
  display: block;
  left: 0;
  transform: translateY(-50%) scale(0.60);
  transform-origin: left center;
  width: calc(166.667% - 16px);
  padding-left: 6px;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
\`

return {
  apply(ctx) {
    if (typeof styles !== 'undefined') {
      styles.insert(chipCss)
    }
    const inputTriggers = ctx.get('inputTriggers')
    if (inputTriggers === undefined) return
    const source = {
      trigger: '@',
      name: 'file',
      order: 10,
      candidates: async (session, req) => {
        try {
          const res = await host.call('atp:list', { query: req.query, sessionId: session.sessionId })
          if (res === null || typeof res !== 'object' || !Array.isArray(res.entries)) return []
          return res.entries.map((e) => ({
            name: e.name,
            description: e.rel || e.name,
            icon: e.isDir ? '📁' : '📄',
          }))
        } catch (e) {
          return []
        }
      },
      onPick: ({ candidate }) => {
        const rel = candidate.description || candidate.name
        return {
          insert: {
            source: 'file',
            ref: rel,
            label: candidate.name,
            clipboardText: rel,
          },
        }
      },
      codec: {
        clipboardText: (ref) => ref,
        serialize: async (ref) => ref,
      },
    }
    ctx.effect(() => inputTriggers.registerSource(source))
  },
}
`

export { hostCode, clientCode }
