/**
 * The space battle seen from Macross City (#1013). David: "the outside battle
 * sits low, it should be higher up where the player can more easily see it."
 *
 * The battle is a camera-relative shell (render/battle), its bow front centred
 * on the horizon at +x, which is where the city's window wall faces. From the
 * street that puts it behind the skyline. Inside the city the whole battle is
 * tilted up about the world's z axis by what the skyline ahead of the eye
 * demands, this frame, from wherever the eye is: the street, each Veritech
 * mode, a rooftop, a footbridge. Rays across the front's width are marched
 * over the city's roof heights to the glass, and the tilt is the one that
 * shows most of them over the roofs and under the girders, as near as it can
 * to a lift over the median skyline ahead (battleTilt). Where nothing stands
 * between the eye and the glass (the esplanade, high near the window) the
 * battle stays where it was, in frame. A fixed lift could not do both: it
 * either stays behind the roofs mid-city or leaves the top of the view at the
 * window (the first cut of #1013 did that to the `city-window` shot).
 *
 * Taste call (taste:silhouettes): kept by David (2026-12-12, #1027).
 * `?skybattle=low` is the debug word for the placement before #1013.
 */
import { CITY, WINDOW_DEPTH, type CityLayout } from './layout';

export type SkyBattle = 'high' | 'low';

/** `?skybattle=low` keeps the battle on the horizon as before #1013; anything else raises it. */
export function pickSkyBattle(search: string): SkyBattle {
	const raw = new URLSearchParams(search).get('skybattle')?.trim().toLowerCase();
	return raw === 'low' ? 'low' : 'high';
}

/**
 * How the battle re-seats from the city (#1511, an open card; `view`): 'reseat'
 * as shipped (heldTilt, easing, wherever the eye looks), or `?skyhold=still`
 * (cityTilt: never while any of the window can be on screen).
 */
export type SkyHoldPolicy = 'reseat' | 'still';

/** `?skyhold=still` holds the battle still while the window shows; anything else re-seats as shipped. */
export function pickSkyHold(search: string): SkyHoldPolicy {
	const raw = new URLSearchParams(search).get('skyhold')?.trim().toLowerCase();
	return raw === 'still' ? 'still' : 'reseat';
}

const DEG = Math.PI / 180;

export const SKY_BATTLE = {
	/**
	 * Above the skyline the median ray is hidden up to, where the tilt aims
	 * when several show as much: the front's ships and fire reach about 8
	 * degrees under its centre line, so this keeps most of it clear.
	 */
	lift: 10 * DEG,
	/**
	 * What a degree away from `lift` over the skyline costs, in share of the
	 * front's middle shown: one ray more in sight (a ninth) is worth about
	 * seven degrees, so a tall building at the eye's side cannot tip the
	 * whole front for one ray.
	 */
	straying: 0.015,
	/** Never tipped further than this: a chase camera's view tops out not far above it. */
	max: 22 * DEG,
	/** The rays, degrees either side of +x, the middle of the front (plan.ts: spread 36, hero 12 off). */
	halfWidth: 24,
	raysStep: 6,
	/**
	 * Rays (of the front's nine) the held tilt may show fewer than the best
	 * before the battle re-seats (#1234): under that it holds still.
	 */
	hold: 1,
	/** Metres the eye may move up or down before the tilt is judged from its new height: more than any bob or shake. */
	bob: 0.5,
	/** Seconds for the tilt to close most of a gap (a cut, a turn of the street), so it never jumps. */
	ease: 0.5
} as const;

/** The window's glass face: where a line of sight leaves the hold. */
export const GLASS_X = CITY.x1 - WINDOW_DEPTH;
/** Grid cell for the roof heights, metres. */
const CELL = 5;
/** Roofs nearer the eye than this are ignored: it is in or against that building. */
const NEAR = 12;

/** The city's roof heights on a grid: what a line of sight toward the window passes over. */
export interface Skyline {
	readonly nx: number;
	readonly nz: number;
	readonly tops: Float32Array;
}

/** Each cell's highest roof (0 for open ground), from every building part over it. */
export function skylineOf(layout: CityLayout): Skyline {
	const nx = Math.ceil((CITY.x1 - CITY.x0) / CELL);
	const nz = Math.ceil((CITY.z1 - CITY.z0) / CELL);
	const tops = new Float32Array(nx * nz);
	for (const b of layout.buildings)
		for (const p of b.parts) {
			const i0 = Math.max(0, Math.floor((p.x0 - CITY.x0) / CELL));
			const i1 = Math.min(nx - 1, Math.floor((p.x1 - CITY.x0) / CELL));
			const k0 = Math.max(0, Math.floor((p.z0 - CITY.z0) / CELL));
			const k1 = Math.min(nz - 1, Math.floor((p.z1 - CITY.z0) / CELL));
			for (let i = i0; i <= i1; i++)
				for (let k = k0; k <= k1; k++) {
					const at = i * nz + k;
					if (p.y1 > tops[at]!) tops[at] = p.y1;
				}
		}
	return { nx, nz, tops };
}

const built = new WeakMap<CityLayout, Skyline>();

/** skylineOf, made once per layout: the frame asks every time. */
export function skylineFor(layout: CityLayout): Skyline {
	let sky = built.get(layout);
	if (!sky) built.set(layout, (sky = skylineOf(layout)));
	return sky;
}

function topAt(sky: Skyline, x: number, z: number): number {
	const i = Math.floor((x - CITY.x0) / CELL),
		k = Math.floor((z - CITY.z0) / CELL);
	if (i < 0 || k < 0 || i >= sky.nx || k >= sky.nz) return 0;
	return sky.tops[i * sky.nz + k]!;
}

type Eye = { readonly x: number; readonly y: number; readonly z: number };

/**
 * One ray across the front, along yaw (radians off +x, toward +z): the
 * elevation it is hidden up to on its way to the glass, -Infinity if nothing
 * rises over the eye, or null when it meets a side wall before the glass.
 */
function hiddenUpTo(sky: Skyline, eye: Eye, yaw: number): number | null {
	const dx = Math.cos(yaw),
		dz = Math.sin(yaw);
	const run = (GLASS_X - eye.x) / dx;
	if (!(run > 0)) return null;
	const zEnd = eye.z + dz * run;
	if (zEnd <= CITY.z0 || zEnd >= CITY.z1) return null;
	let worst = -Infinity;
	for (let t = NEAR; t < run; t += CELL / 2) {
		const h = topAt(sky, eye.x + dx * t, eye.z + dz * t);
		if (h > eye.y) worst = Math.max(worst, Math.atan2(h - eye.y, t));
	}
	return worst;
}

/** The window's open band, metres up: the sill, and under the girders with room for the front's top. */
const SILL = 14;
const WINDOW_TOP = CITY.ceiling - CITY.girderDepth - 30;
/** Tilts tried, from level to `max`. */
const TRY_STEP = 1 * DEG;

interface Ray {
	readonly yaw: number;
	/** Elevation it is hidden up to; -Infinity for none. */
	readonly hidden: number;
	/** Distance to the glass along the ground. */
	readonly run: number;
}

function raysFrom(sky: Skyline, eye: Eye): Ray[] {
	const rays: Ray[] = [];
	for (let deg = -SKY_BATTLE.halfWidth; deg <= SKY_BATTLE.halfWidth; deg += SKY_BATTLE.raysStep) {
		const yaw = deg * DEG;
		const hidden = hiddenUpTo(sky, eye, yaw);
		if (hidden !== null) rays.push({ yaw, hidden, run: (GLASS_X - eye.x) / Math.cos(yaw) });
	}
	return rays;
}

/** The median elevation the front's middle is hidden up to from `eye`; -Infinity when its view is open. */
export function skylineAngle(sky: Skyline, eye: Eye): number {
	const hidden = raysFrom(sky, eye).map((r) => r.hidden);
	// Facing away from the window, or along a side wall: nothing to clear.
	if (hidden.length === 0) return -Infinity;
	hidden.sort((a, b) => a - b);
	return hidden[Math.floor(hidden.length / 2)]!;
}

/**
 * How far to tilt the battle up, radians about +z (+x toward +y), for an eye
 * in the city's frame. Of the tilts from level to `max`, the one that shows
 * the most of the front's middle: rays that clear the roofs and meet the
 * glass between the sill and the girders. Among tilts that show as much, the
 * nearest `lift` over the median skyline ahead, so an open view stays level
 * and a street's view climbs over the roofs rather than down a gap.
 */
export function battleTilt(sky: Skyline, eye: Eye): number {
	const rays = raysFrom(sky, eye);
	return rays.length === 0 ? 0 : bestTilt(rays, eye).tilt;
}

/** How many of `rays` clear the roofs and meet the glass in the window's band with the front tipped by `tilt`. */
function seenAt(rays: readonly Ray[], eye: Eye, tilt: number): number {
	let seen = 0;
	for (const r of rays) {
		// The ray's own elevation once the front tips: (cos yaw cos t, cos yaw sin t, sin yaw).
		const e = Math.asin(Math.cos(r.yaw) * Math.sin(tilt));
		const y = eye.y + Math.tan(e) * r.run;
		if (r.hidden < e && y > SILL && y < WINDOW_TOP) seen++;
	}
	return seen;
}

function bestTilt(rays: readonly Ray[], eye: Eye): { tilt: number; seen: number } {
	const sorted = rays.map((r) => r.hidden).sort((a, b) => a - b);
	const target = Math.min(
		SKY_BATTLE.max,
		Math.max(0, sorted[Math.floor(sorted.length / 2)]! + SKY_BATTLE.lift)
	);
	let best = 0,
		bestSeen = 0,
		bestScore = -Infinity;
	for (let tilt = 0; tilt <= SKY_BATTLE.max + 1e-9; tilt += TRY_STEP) {
		const seen = seenAt(rays, eye, tilt);
		const score = seen / rays.length - (SKY_BATTLE.straying * Math.abs(tilt - target)) / DEG;
		if (score > bestScore + 1e-9) {
			best = tilt;
			bestSeen = seen;
			bestScore = score;
		}
	}
	return { tilt: best, seen: bestSeen };
}

/** What the battle holds from the city (#1234): its tilt and the eye height it was judged from. */
export interface SkyHold {
	readonly tilt: number;
	readonly y: number;
}

/**
 * The tilt to show from `eye`, given what the battle `held` (null on a cut,
 * into the city or a first frame, which takes battleTilt at once). The battle
 * sits at infinity (#1234): it must not climb and sink with the eye, with each
 * step of a walk, a bob, a shake or a climb. So it is judged from the height
 * it was last judged from until the eye has moved more than `bob` from it,
 * which no bob or shake does; and the held tilt stays while it shows the
 * front's middle nearly as well as the best tilt from here (within `hold`
 * rays). The battle re-seats only where the roofs would hide it, or where it
 * would leave the window's band.
 */
export function heldTilt(sky: Skyline, eye: Eye, held: SkyHold | null): SkyHold {
	if (held === null) return { tilt: battleTilt(sky, eye), y: eye.y };
	const y = Math.abs(eye.y - held.y) <= SKY_BATTLE.bob ? held.y : eye.y;
	const at = { x: eye.x, y, z: eye.z };
	const rays = raysFrom(sky, at);
	if (rays.length === 0) return y === held.y ? held : { tilt: held.tilt, y };
	const best = bestTilt(rays, at);
	const tilt = seenAt(rays, at, held.tilt) >= best.seen - SKY_BATTLE.hold ? held.tilt : best.tilt;
	return tilt === held.tilt && y === held.y ? held : { tilt, y };
}

/**
 * Where the eye looks and how far its picture reaches off that line, radians
 * (screenReach): enough to tell whether the window wall can be on screen.
 */
export interface SkyGaze {
	readonly forward: Eye;
	readonly reach: number;
}

/** Half the screen's diagonal as an angle off the line of sight, for a lens of `fov` (vertical when wider than tall, else horizontal, as scene.ts sets it). */
export function screenReach(fov: number, width: number, height: number): number {
	const t = Math.tan(fov / 2);
	const wide = width >= height;
	const across = wide ? (t * width) / Math.max(height, 1) : t;
	const up = wide ? t : (t * height) / Math.max(width, 1);
	return Math.atan(Math.hypot(across, up));
}

/**
 * Whether any of the window wall can be on screen (#1511). From the city the
 * battle is seen only through the glass, which faces the eye from +x, so every
 * direction that can meet it has a +x part: the picture is clear of it only
 * when its whole cone, `reach` either side of the line of sight, points at or
 * behind the plane across the eye. A few degrees spare for the shake's turn.
 */
export function glassInView(gaze: SkyGaze): boolean {
	const f = gaze.forward;
	const len = Math.hypot(f.x, f.y, f.z);
	if (!(len > 0)) return true;
	const off = Math.acos(Math.max(-1, Math.min(1, f.x / len)));
	return off < Math.PI / 2 + gaze.reach + GLASS_SPARE;
}

const GLASS_SPARE = 3 * DEG;

/**
 * The tilt the city shows this frame (#1511): what heldTilt would seat, but
 * only while the window is off screen. The battle sits at infinity, so it
 * must never be seen to move while the eye does, and every re-seat is a move:
 * coming down toward the glass, the sill hides the front's lower rays one
 * after another and heldTilt climbs a degree for each metre or two of the
 * descent, in step with the eye. So while the glass can be seen the battle
 * keeps the tilt it has, even if the sill or the roofs now hide some of it,
 * as a real window would; it re-seats (at once, unseen) when the eye looks
 * away. A cut (held null) still takes battleTilt.
 */
export function cityTilt(sky: Skyline, eye: Eye, held: SkyHold | null, gaze: SkyGaze): SkyHold {
	return held !== null && glassInView(gaze) ? held : heldTilt(sky, eye, held);
}

/** The tilt eased toward `target` over `dt` seconds; a first frame (`current` null) takes it at once. */
export function easeTilt(current: number | null, target: number, dt: number): number {
	if (current === null) return target;
	const k = 1 - Math.exp(-Math.max(0, dt) / SKY_BATTLE.ease);
	return current + (target - current) * k;
}
