/**
 * Shared wire types for the `atFilePicker` Host Remote.
 * These types ride the typert codec in both directions, so they must stay
 * plain JSON-serializable data (no classes, no functions, no Date).
 */

/** One workspace entry shown as a candidate in the '@' menu. */
export interface AtpEntry {
  /** Base name of the entry. */
  readonly name: string
  /** Path relative to the session workspace root, '/' separated. */
  readonly rel: string
  /** Whether the entry is a directory. */
  readonly isDir: boolean
}

/** Request to list one directory level of the session workspace. */
export interface AtpListRequest {
  /**
   * Text between '@' and the caret. '/' separates directory segments; the
   * final segment (when the query does not end with '/') is a case-insensitive
   * name prefix filter.
   */
  readonly query: string
  /** Session id whose workspace root is listed. */
  readonly sessionId: string
}

/** Listing response: either entries or a machine-readable failure. */
export type AtpListResult =
  | {
      readonly ok: true
      /** Workspace root the listing was relative to. */
      readonly root: string
      /** Absolute directory actually listed. */
      readonly dir: string
      /** Entries after filtering (before the 50-row cap). */
      readonly count: number
      readonly entries: readonly AtpEntry[]
    }
  | { readonly ok: false; readonly error: string }
