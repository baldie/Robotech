/**
 * Whether a passing build is promoted to robocross.vercel.app. On since
 * 2026-12-06 (#51): the bypass secret works and the gate passes.
 *
 * Safe in either order relative to David turning off Vercel's "Auto-assign
 * Custom Production Domains" (tools/autonomy/SETUP.md §4): while auto-assign is
 * still on, a passing build is already production, and the gate sees that and
 * logs "already production" instead of promoting (vercel.ts). Once it is off,
 * the gate is what moves production.
 */
export const PROMOTE = true;
