/**
 * Whether a passing build is promoted to robotech.baldie.ai. On since
 * 2026-12-06 (#51): the bypass secret works and the gate passes. Switched on
 * before David turns off Vercel's auto-assign of the production domain, so the
 * site never sits frozen between the two steps (tools/autonomy/SETUP.md).
 */
export const PROMOTE = true;
