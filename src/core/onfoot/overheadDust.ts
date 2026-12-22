/**
 * Dust from an underground ceiling (#2460): the player is in the road tunnel
 * (#671), a depot's bunker (#1074) or the hangar hall under it (#1258), and an
 * Intruder walks on the street above. Each of its footfalls shakes one short
 * shower loose from the ceiling, right under the foot, so the dust says where
 * it is and which way it is going. It stops, the dust stops.
 *
 * It reads the foes' `step` and `land` events (core/body/events), one shower
 * each, on the step the foot came down. The player's own feet make no such
 * event, so they never set it off; nor do a foe's in the tunnel itself, or
 * one off to the side of the ceiling or out of range.
 *
 * A bunker is a small room at the back of its lot, and the foes walk the
 * streets: none sets foot on the lot, the nearest pass 30 to 38 m from the room
 * (city 5, a minute of a wave). So the street running past it counts as over
 * it (`roomBeside`): thinner by distance, on the side of the ceiling nearest
 * the foe, so it still says which way it is going.
 *
 * Engine-free, and it decides nothing in play: core/onfoot/ceilingDust holds
 * the puffs, in the pool the buildings' dust (#806) falls from.
 *
 * Taste call (colour-lighting, pacing): every size, count and range is a
 * guess, not yet seen by David. `?ceilingdust=off` turns it off with the rest.
 */
import type { StepEvent } from '../body/events';
import { stompScale, type Stomp } from '../body/stomp';
import { bunkersOf, roomAir } from '../city/bunker';
import type { CityLayout, Rect } from '../city/layout';
import { TUNNEL } from '../city/tunnel';
import { standOf } from '../foes/bodies';
import type { Vec3 } from '../math';
import type { SmokeSpec } from '../smoke/system';

export const OVERHEAD_DUST = {
	/** Puffs a Regult's step shakes loose; a heavier foe more, by its weight. */
	perStep: { desktop: 10, lowPower: 5 },
	/** The heaviest landing shakes loose this many times a step's puffs at most. */
	most: 1.5,
	/** In a hall, a foot farther than this from the player on plan (m) shakes nothing loose. */
	range: 45,
	/** A foot this far past a hall's edge (m) still shakes it: a pod's legs stand wide of its body. */
	beside: 4,
	/** The same for a bunker's room: the street in front of its lot, no farther. */
	roomBeside: 42,
	/** The share of its puffs a foot at the edge of that reach shakes loose, all of them right overhead. */
	least: 0.4,
	/** Its soles are within this of the street over the ceiling (m): not on a roof, a deck or in the air. */
	soles: 2,
	/** A shower falls this far in from the walls, clear of a bunker's pipes, and starts this far under the ceiling (m). */
	wall: 1.6,
	under: 0.08,
	/** Its puffs let go over this long (s), the first at the impact. */
	over: 0.35,
	/** A ceiling at least this far over its floor (m) is a hall's: bigger puffs, falling further. */
	hall: 8
} as const;

/** A bunker room's shower: 4.5 m floor to ceiling, so small puffs that die before they land. */
export const ROOM_SHOWER: SmokeSpec = {
	life: [1.1, 1.8],
	size: [0.07, 0.34],
	sizeJitter: [0.7, 1.3],
	rise: -1.7,
	scatter: 0.25,
	drag: 1.4,
	spread: 0.8,
	wind: [0.04, 0.02],
	spin: 0.4,
	alpha: 0.6,
	fadeIn: 0.08,
	fadeOut: 0.45,
	tone: [0, 0.2],
	flame: false
};

/** The tunnel's and the hangar hall's: read from the road 16 m under the ceiling, so wider and longer. */
export const HALL_SHOWER: SmokeSpec = {
	...ROOM_SHOWER,
	life: [1.6, 2.4],
	size: [0.14, 0.5],
	sizeJitter: [0.5, 1.4],
	rise: -4.6,
	scatter: 1.4,
	drag: 1.8,
	spread: 1.7
};

/** An underground space with the street over it. */
export interface Underground {
	/** Its ceiling on plan. */
	readonly plan: Rect;
	readonly floor: number;
	readonly ceiling: number;
	/** The street over the ceiling, where the foes walk. */
	readonly street: number;
	/** Where the ceiling is open: a stair's well, the hangar lift's shaft. */
	readonly open: Rect | null;
}

/** Every underground space in the city: the tunnel portal to portal, the bunkers' rooms, the hangars' halls. */
export function undergrounds(layout: CityLayout): Underground[] {
	const out: Underground[] = [];
	const t = layout.tunnel;
	if (t)
		out.push({
			plan: { x0: t.mouths[0].portal, x1: t.mouths[1].portal, z0: t.z0, z1: t.z1 },
			floor: t.road,
			ceiling: -TUNNEL.roof,
			street: 0,
			open: null
		});
	for (const { bunker: b } of bunkersOf(layout))
		out.push({
			plan: roomAir(b),
			floor: b.deep,
			ceiling: b.ground,
			street: b.ground,
			open: b.pit
		});
	for (const h of layout.spacyHangars ?? [])
		out.push({
			plan: h.hall,
			floor: h.floor,
			ceiling: h.ceiling,
			street: h.ground,
			open: h.pad
		});
	return out;
}

const within = (r: Rect, x: number, z: number, pad = 0) =>
	x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;

/** The underground space a body at `at` is in, or null: out on the street, in a building, on a tunnel's ramp. */
export function undergroundAt(spaces: readonly Underground[], at: Vec3): Underground | null {
	return (
		spaces.find((s) => at.y > s.floor - 1 && at.y < s.ceiling && within(s.plan, at.x, at.z)) ?? null
	);
}

/** One footfall's shower: where it starts, how many puffs, and what they are like. */
export interface Shower {
	readonly at: Vec3;
	readonly puffs: number;
	readonly hall: boolean;
}

/** Metres from (x, z) to the nearest edge of `r`, on plan; 0 over it. */
const beyond = (r: Rect, x: number, z: number) =>
	Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The nearest point of the space's ceiling to (x, z): in from its walls, and out of its open well. */
function onCeiling(s: Underground, x: number, z: number): Vec3 | null {
	const w = OVERHEAD_DUST.wall;
	const r = { x0: s.plan.x0 + w, x1: s.plan.x1 - w, z0: s.plan.z0 + w, z1: s.plan.z1 - w };
	const p = { x: clamp(x, r.x0, r.x1), z: clamp(z, r.z0, r.z1) };
	const y = s.ceiling - OVERHEAD_DUST.under;
	const o = s.open;
	if (!o || !within(o, p.x, p.z, w)) return { ...p, y };
	// Out by the well's nearest side with ceiling past it.
	const out = [
		{ x: o.x0 - w, z: p.z },
		{ x: o.x1 + w, z: p.z },
		{ x: p.x, z: o.z0 - w },
		{ x: p.x, z: o.z1 + w }
	]
		.filter((q) => q.x >= r.x0 && q.x <= r.x1 && q.z >= r.z0 && q.z <= r.z1)
		.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
	return out ? { ...out, y } : null;
}

/**
 * The showers this step's footfalls shake loose over a player whose body is
 * at `at`: one for each foe's foot that came down on the street over the
 * ceiling they are under, nearest first. None above ground.
 */
export function overheadShowers(
	spaces: readonly Underground[],
	at: Vec3,
	stomps: readonly Stomp[],
	lowPower: boolean
): Shower[] {
	if (!stomps.length) return [];
	const space = undergroundAt(spaces, at);
	if (!space) return [];
	const t = OVERHEAD_DUST;
	const hall = space.ceiling - space.floor >= t.hall;
	const reach = hall ? t.beside : t.roomBeside;
	const step = t.perStep[lowPower ? 'lowPower' : 'desktop'];
	const far = (e: Pick<StepEvent, 'at'>) => Math.hypot(e.at.x - at.x, e.at.z - at.z);
	return stomps
		.filter(
			(e) =>
				Math.abs(e.at.y - standOf(e.who.model) - space.street) <= t.soles &&
				beyond(space.plan, e.at.x, e.at.z) <= reach &&
				(!hall || far(e) <= t.range)
		)
		.sort((a, b) => far(a) - far(b))
		.flatMap((e) => {
			const spot = onCeiling(space, e.at.x, e.at.z);
			if (!spot) return [];
			const share = hall
				? 1
				: 1 - (1 - t.least) * (beyond(space.plan, e.at.x, e.at.z) / t.roomBeside);
			const puffs = Math.max(1, Math.round(step * share * Math.min(t.most, stompScale(e))));
			return [{ at: spot, puffs, hall }];
		});
}
