/**
 * A foe faces you through its shot (#3018). A hunt's fire walks in from wide
 * of its quarry by metres (guide/skill `firstMiss`), set at its stand-off. The
 * same metres up close lay beside it, or behind it, and as it fires only what
 * it faces (#1241) it swung right round to throw the miss. So:
 *
 * - **The miss shrinks with the range** (`missScale`): a burst's whole
 *   pattern, how wide it opens and how far it walks, is its share of what it
 *   is from `full` out. Bursts still walk in, one by one, at any range.
 * - **No round leaves the cone about its quarry** (`inCone`): `narrow` up
 *   close, `wide` from `far` out, whatever its scatter or however fast the
 *   quarry has gone since the burst was laid. The torso and the round both
 *   take their line from here, so they agree.
 *
 * - **Too near to miss to the side, it misses over the top** (`overTop`): the
 *   cone is narrower there than the machine, so its opening bursts pass just
 *   over it and come down. Its guns take the height; its torso does not turn.
 *   "Over" is measured across the line of fire (`aimedOver`, #3062), so it
 *   clears the machine as well when the foe fires steeply down or up at it.
 *
 * It limits how far off a foe's aim may be, and picks no tactic (Decision
 * 0021). Engine-free, nothing random. Taste call (pacing): every number is a
 * guess, not yet seen by David.
 */
import type { Vec3 } from '../math';

const DEG = Math.PI / 180;

export const AIM_CONE = {
	/** Its half-angle at `near` metres and under, and at `far` and over, rad; between, in step with the range. */
	near: 20,
	far: 110,
	narrow: 8 * DEG,
	wide: 14 * DEG,
	/** Its misses are all their metres from this range out, m; nearer, their share of it, down to `near`'s: at its feet a round can still miss. */
	full: 60,
	/** A round is aimed no shorter of its quarry than this share of the range... */
	short: 0.65,
	/** ...nor nearer its own middle than this, past its muzzles, metres: with no room short, it goes as far past. */
	clear: 7,
	/** The most it clears a machine by, across the line of fire, with a miss the cone leaves no room for, metres: clear of it (core/death `craftRadius`). */
	over: 10,
	/** The least a burst laid wide of an elevated pilot clears their middle by, metres (#3637): past core/death `footRadius`. */
	pilot: 2.5,
	/** A burst laid this near an elevated pilot or nearer, metres, is meant for them (core/death `footRadius`): it is not lifted off. */
	onPilot: 1.6,
	/** The steepest it fires, up or down, to pass one, rad: with no room over it, it passes under. */
	steep: 80 * DEG
} as const;

/** The share of its misses' metres a foe throws at a quarry `d` m off along its line of fire: one high over it is not close. */
export function missScale(d: number, t: typeof AIM_CONE = AIM_CONE): number {
	return Math.min(1, Math.max(d, t.near) / t.full);
}

/** The most a round may be aimed off a quarry `d` m off, rad on plan. */
export function coneAt(d: number, t: typeof AIM_CONE = AIM_CONE): number {
	const k = Math.min(1, Math.max(0, (d - t.near) / (t.far - t.near)));
	return t.narrow + (t.wide - t.narrow) * k;
}

/**
 * How far over a machine `d` m off on plan, `range` along the line of fire, a
 * burst laid to miss by `miss` m passes, metres across that line: 0 where the cone has room
 * for the miss to the side.
 */
export function overTop(
	miss: number,
	d: number,
	range: number,
	t: typeof AIM_CONE = AIM_CONE
): number {
	return range * Math.tan(coneAt(d, t)) < t.over ? Math.min(t.over, miss) : 0;
}

/**
 * How far a round laid to miss an elevated pilot by `wide` m, `range` along
 * the line of fire, must clear their middle by, metres (#3637). It flies on
 * past its aim, so a miss laid short of them is none. 0 once the walk has come
 * in: that burst is meant for them.
 */
export function overPilot(wide: number, range: number, t: typeof AIM_CONE = AIM_CONE): number {
	return wide * missScale(range, t) > t.onPilot ? t.pilot : 0;
}

/**
 * The height to aim at `along` m off on plan from `gun`, for the round to pass
 * `by` m over `quarry` across the line of fire, however steep (#3062): the line
 * to the quarry, tilted up. Under it where that clears it by more, the line up
 * being held to `steep`.
 */
export function aimedOver(
	gun: Vec3,
	quarry: Vec3,
	along: number,
	by: number,
	t: typeof AIM_CONE = AIM_CONE
): number {
	const d = Math.hypot(quarry.x - gun.x, quarry.z - gun.z);
	const up = quarry.y - gun.y;
	const rise = Math.atan2(up, d);
	const tilt = Math.asin(Math.min(1, by / Math.max(1e-6, Math.hypot(d, up))));
	const over = Math.min(rise + tilt, t.steep);
	const under = Math.max(rise - tilt, -t.steep);
	return gun.y + along * Math.tan(over - rise >= rise - under ? over : under);
}

/**
 * `line`, a round's aim, brought inside the cone from `eye` (the foe's middle)
 * about `quarry`, on plan; its height is left alone. Never closer to the quarry
 * than `nearest`: one inside that lands short of it, or past it with no room.
 */
export function inCone(
	line: Vec3,
	quarry: Vec3,
	eye: Vec3,
	nearest = 0,
	t: typeof AIM_CONE = AIM_CONE
): Vec3 {
	const dx = quarry.x - eye.x;
	const dz = quarry.z - eye.z;
	const d = Math.hypot(dx, dz);
	if (d < 1e-6) return line;
	const ux = dx / d;
	const uz = dz / d;
	const lx = line.x - eye.x;
	const lz = line.z - eye.z;
	const wasAlong = lx * ux + lz * uz;
	const wasSide = lz * ux - lx * uz;
	let along = wasAlong < Math.min(d, t.clear) ? 2 * d - wasAlong : Math.max(wasAlong, d * t.short);
	const most = along * Math.tan(coneAt(d, t));
	let side = Math.min(most, Math.max(-most, wasSide));
	if (Math.hypot(along - d, side) < nearest - 1e-6) {
		side = 0;
		along = d - nearest >= Math.min(d, t.clear) ? d - nearest : d + nearest;
	}
	if (along === wasAlong && side === wasSide) return line;
	return {
		x: eye.x + ux * along - uz * side,
		y: line.y,
		z: eye.z + uz * along + ux * side
	};
}
