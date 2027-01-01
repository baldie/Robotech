/**
 * Where the mesa on the way into the Earth town stands, and its tunnel's line
 * (#2905): the few facts of ./mesa that the storm and the ground's shader read.
 * On their own, since a first visit downloads what those two import (#1432);
 * the shapes themselves come with the Earth town.
 *
 * Engine-free, no state. ./mesa has the whole design.
 */

/** A spot on plan. In a mesa's own frame x runs out of the town's mouth, from the middle of it. */
export interface Spot {
	readonly x: number;
	readonly z: number;
}

export const TUNNEL = {
	/** Half its width, and its height (m): a Cyclone with an Invid (3.75 m wide) behind it. */
	half: 4.5,
	tall: 6.5,
	/** Its middle line, from the yard's mouth to the town's: straight, one bend, straight. */
	line: [
		{ x: -92, z: -40 },
		{ x: -60, z: -40 },
		{ x: -36, z: 0 },
		{ x: 0, z: 0 }
	],
	/** Past this (its own x) one is in the town's, short of it in the yard's. */
	swap: -48,
	/** Its floor, over the sand (m). */
	floor: 0.12
} as const satisfies {
	half: number;
	tall: number;
	line: readonly [Spot, Spot, Spot, Spot];
	swap: number;
	floor: number;
};

/** Where the town's mouth is in the one by the town, and in the one by the yard. */
export const MESA_AT = {
	town: { x: -920, z: 0 },
	yard: { x: -800, z: -810 }
} as const satisfies Record<string, Spot>;
export type Side = keyof typeof MESA_AT;

/** (x, z) in the frame of the mesa on `side`. */
export const inMesa = (side: Side, x: number, z: number): Spot => ({
	x: x - MESA_AT[side].x,
	z: z - MESA_AT[side].z
});
/** ...and back. */
export const fromMesa = (side: Side, x: number, z: number): Spot => ({
	x: x + MESA_AT[side].x,
	z: z + MESA_AT[side].z
});

/** How far out from the tunnel's middle line the place at `p` (a mesa's own frame) is (m); Infinity past its ends. */
export function offLine(p: Spot): number {
	const { line } = TUNNEL;
	if (p.x < line[0].x || p.x > line[3].x) return Infinity;
	let least = Infinity;
	for (let i = 0; i + 1 < line.length; i++) {
		const [a, b] = [line[i]!, line[i + 1]!];
		const [ux, uz] = [b.x - a.x, b.z - a.z];
		const t = Math.min(Math.max(((p.x - a.x) * ux + (p.z - a.z) * uz) / (ux * ux + uz * uz), 0), 1);
		least = Math.min(least, Math.hypot(p.x - a.x - ux * t, p.z - a.z - uz * t));
	}
	return least;
}

/** Which mesa's tunnel (x, z) is in; null outside both. */
export function tunnelAt(x: number, z: number): Side | null {
	for (const side of ['town', 'yard'] as const)
		// A mitre's corner is further from the line than the straight's wall.
		if (offLine(inMesa(side, x, z)) < TUNNEL.half + 1.5) return side;
	return null;
}

/** The corner of the ground the yard and its mesa have, all of it beyond where the storm lets anyone from the town. */
const CORNER = { x: -725, z: -735, past: 965, spine: 145 } as const;
export const atYard = (x: number, z: number): boolean =>
	x < CORNER.x && z < CORNER.z && Math.hypot(-x - CORNER.spine, z) > CORNER.past;

/** Where someone at `at` is moved to in the bend's dark: null for nowhere. */
export function passage(at: Spot): Spot | null {
	const side = tunnelAt(at.x, at.z);
	if (!side) return null;
	const to = inMesa(side, at.x, at.z).x > TUNNEL.swap ? 'town' : 'yard';
	if (to === side) return null;
	const own = inMesa(side, at.x, at.z);
	return fromMesa(to, own.x, own.z);
}

/** The yard, by the yard's mouth: how far it runs from the mesa, and each way along it (m). */
export const YARD = {
	deep: 52,
	wide: 30,
	/**
	 * Its board fence (#4330): how tall (m), and how far apart its posts. Over a
	 * Scout's eye and a standing pilot's head, so neither sees the other; a Scout's
	 * back goes by over the top of it.
	 */
	fence: 2.2,
	post: 3.25,
	/** Where the pilot starts, this far from the mesa (m). */
	start: 40,
	/** The storm stands this far from its middle, all round (m): there is room to patrol before it. */
	storm: 158
} as const;

/** The yard's mouth, in the world. */
export const YARD_MOUTH: Spot = fromMesa('yard', TUNNEL.line[0].x, TUNNEL.line[0].z);
/** The middle of the yard: what its storm stands round. */
export const YARD_MIDDLE: Spot = { x: YARD_MOUTH.x - YARD.deep / 2, z: YARD_MOUTH.z };
