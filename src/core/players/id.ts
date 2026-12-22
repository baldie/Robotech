/** Who is playing (#2427, #2428): apart from `world`, so the step itself can name its player. */

/** A player for good: from the reconnect token (`playerIdOf`), never the room's seat, a connection. */
export type PlayerId = string;

/** The one player of a single-player world. */
export const SOLO: PlayerId = 'solo';
