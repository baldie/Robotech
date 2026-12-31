// Which side of a blind pair is which (#4065). Stub.
export const BLIND = ['blast', 'fall', 'order', 'cell'] as const;
export type BlindScript = (typeof BLIND)[number];
export const SIDES = ['x', 'y'] as const;
export type Side = (typeof SIDES)[number];
/** What plays: Earth's default, or the colony by its hand-set reference. */
export type Plays = 'directed' | 'reference';
export const playsOf = (seed: number, script: BlindScript, side: Side): Plays => (
	void [seed, script, side],
	'directed'
);
