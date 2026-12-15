// Deploy batching (#1014). A burst of merges to main makes at most one
// production build per BATCH_MINUTES, not one per merge. Since #1534 the deploy
// workflow (deploy-catch-up.yml, catch-up.ts) is the only way main reaches
// production, and it does the batching: it builds main's head at once when the
// last production build is older than the window, else waits the window out
// and builds the head as it is then. (Before #1534 the Ignored Build Step also
// batched push builds by reading Vercel's commit statuses; that code is gone.)
//
// Plain .mjs on purpose, like quiet-hours.mjs: node: and globals only.

/**
 * The kill switch. 0 builds every head of main as soon as it lands (outside
 * quiet hours): one production build per merge. The one place this number
 * lives: the catch-up and the merge sweep both read it from here.
 */
export const BATCH_MINUTES = 8;
