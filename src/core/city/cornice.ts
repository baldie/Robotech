/**
 * The cornice (#419): a slab standing proud of the wall round a box part's
 * top, the stills' heavy capping line. render/city/build draws it; it lives in
 * core so what stands on a wall under it knows its band (#1732: a top-storey
 * bridge door ran up into it; #1733: shop signs do too). Its top is the roof's,
 * so it stands under the last storey's glass (facade.ts keeps the top 0.6 m clear).
 *
 * Engine-free.
 */
import type { Part } from './layout';

/** How far it stands out from the wall, how deep it is under the roof, and the lowest part that wears one. Metres. */
export const CORNICE = { out: 0.55, depth: 0.95, min: 6 } as const;

/** Whether a part wears a cornice: every box part of `CORNICE.min` or more. */
export const capped = (p: Part) => p.shape === 'box' && p.y1 - p.y0 >= CORNICE.min;

/** The cornice's underside on a part, or null when it wears none: nothing on its walls reaches above it. */
export const corniceBottom = (p: Part): number | null => (capped(p) ? p.y1 - CORNICE.depth : null);
