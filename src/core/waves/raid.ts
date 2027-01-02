/**
 * Raids (#834): the waves break in somewhere new, and land somewhere new.
 * David: "The Intruders that cutscene it needs to be a cut scene where The
 * Intruders fully come in the door closes and they land somewhere in the city
 * this will prevent players from camping the spot an additionally subsequent
 * waves should come in from brand new explosions in the walls elsewhere and
 * it should be random".
 *
 * - The first wave is the intruder the player followed in through the doors
 *   (#594): it has gone on to a random spot in the city, out past the lock's
 *   reach (#499), not the same one every run (`raidEntrySpot`).
 * - Every later wave blasts a new hole high in a wall (`pickHole`): never the
 *   window wall, at least `apart` metres from the doors and from every hole
 *   before it this run. Its foes come through one after another and fly
 *   down to a random street crossing (`pickLanding`), well away from the
 *   hole and the player, never on a depot or a spare's bay, a short spread
 *   apart. An emergency shutter slams across the hole behind the last of
 *   them (`shutterWanted`), and the hole stays, shut, for the rest of the run.
 * - That arrival is a cutscene (`Raid.scene`): from the blast until the last
 *   of the wave has landed, the player's machine is held where it is and the
 *   foes hold their fire (core/run), and the camera watches the hole, then
 *   follows the wave's lead down (`raidView`).
 *
 * Random per run, a retry too: every pick comes from the run's seed
 * (`Raid.seed`, drawn when the run is made) and the wave's index, so nothing
 * can be learned and camped. Engine-free; core/run keeps the state on the
 * fixed step, the view only reads it.
 *
 * On for everyone since David kept it (#1082); `?raids=off` is the kill
 * switch, the waves through the doors as #594 has them. Taste call
 * (taste:pacing): every number is a guess.
 */
import type { CeilingBreach } from '../arrival/arrival';
import type { Box } from '../collision/proxy';
import { BOOM, BOOM_SIZE, boomTime } from '../boom/boom';
import { seeded } from '../breach/random';
import { momentZoom } from './flight';
import { playsCutScenes } from '../guardian/windowCut';
import { isDown } from '../combat/damage';
import { clearLine } from '../guide/alert';
import type { Lead } from '../guide/lead';
import type { RoamWorld } from '../guide/roam';
import { clamp, dot, rotateVector, smoothstep, sub, type Vec3 } from '../math';
import { floorUnder, STEP_UP } from '../world/contact';
import { boxesNear, type Occluders } from '../world/occlusion';
import { LAYER } from '../world/layers';
import type { WallFlats, WallSpan } from '../city/hull';

export const RAID = {
	/** Half a blasted hole's height and width, metres: smaller than the doors' frame (22 by 40). */
	half: { y: 18, z: 30 },
	/** Its top this far under the ceiling plate, as the doors' (arrival/wall WALL_BREACH.under). */
	under: 16,
	/**
	 * A hole keeps this far off the hold's corners and off every curve of its
	 * hull (#1177: a rounded corner, a bulge's shoulder), metres, along its wall.
	 */
	margin: 90,
	/** ...and this far, on plan, from the doors and from every hole before it this run. */
	apart: 300,
	/** Its foes land at least this far from the hole, on plan, and at most `far`. */
	near: 400,
	far: 820,
	/** ...and at least this far from the player. */
	player: 300,
	/** ...and this far from a depot's rack or a spare's bay (#446, #451). */
	keepOff: 70,
	/** The wave's foes land this far apart, along the streets from the crossing. */
	spread: 26,
	/**
	 * Touching down (#1033), each needs this much clear street round its spot,
	 * metres: a Glaug's hull is 15 m long. Nothing may stand in that circle
	 * from a kerb's height up to over its roam height, its way down.
	 */
	footprint: 10,
	/** ...above `settle` by this much, metres: its body's top as it starts down. */
	headroom: 20,
	/**
	 * From the blast to the hole opening, ms (#1476): the wall stays whole, the
	 * space behind hidden, until the breach's fireball has built out to its
	 * full size over it, its last puff popped (core/boom: `buildMs`, then 160 ms
	 * to pop, at the breach boom's pace). David: "make sure the breach appears
	 * After the explosion and not before".
	 */
	openMs: Math.ceil((BOOM.buildMs + 160) * boomTime(BOOM_SIZE.breach)),
	/** From the blast to the first foe through the hole, ms: the smoke clears enough to see. */
	blastMs: 1100,
	/** Their flight in, m/s: quicker than the doors' wave, so the cutscene stays short. */
	pace: 150,
	/** The shutter stays open until the last through is this far into the hold, metres. */
	clear: 45,
	/** Open to shut, ms: it slams. */
	shutMs: 650,
	/** The cutscene holds this long after the last foe lands (touches down, #1033), ms. */
	tailMs: 900,
	/**
	 * ...and never runs longer than this, whatever happens, ms: room for the
	 * last one's way down. 17000 (was 15000) for the smooth flight's slower
	 * ends and the boss's moment (#1471): the longest wave across every city
	 * now lands at about 14 s.
	 */
	maxMs: 17000,
	/** The camera's first stand: down the hold from the hole, off to one side, below it. */
	vantage: { ahead: 380, side: 140, below: 150 },
	/** Following the lead: behind it on its line, over it, metres. */
	follow: { back: 120, up: 45, side: 35 },
	/**
	 * Coming down onto the street (#1033), the eye swings in behind it down
	 * the street it lands in, so no roof stands between: back along the
	 * street, over it, metres, by the time its feet are down.
	 */
	street: { back: 130, up: 50 },
	/** ...counting from this far over the street, metres: it is all the way round once the lead is this low. */
	low: 20,
	/** The camera swings from its first stand round onto the follow shot over this far past the hole, metres. */
	swing: [0, 260] as const,
	/** The aim eases from the hole onto the lead over the first this many metres inside the hold. */
	aim: 30,
	/** The follow eye stays at most this far above the hole's centre, metres: clear of the ceiling girders. */
	overHole: 8
} as const;

export type RaidTuning = typeof RAID;

/** The hold's walls, from the city's layout (core/city/layout CITY): its x and z ends and its ceiling. */
export interface RaidHall {
	readonly x0: number;
	/** The window wall's end: never blasted. */
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly ceiling: number;
	/**
	 * The walls' flat stretches (#1177, core/city/hull wallFlats): a hole opens
	 * only on them, `margin` off their ends. Absent: every wall flat end to end.
	 */
	readonly flats?: WallFlats;
}

/**
 * The raids' rules (core/run RunRules.raid): the hold, and the run's seed,
 * fresh each run: the `draw`th in the rules' supply sequence (#1980, `Run.draw`).
 */
export interface RaidRules {
	readonly hall: RaidHall;
	readonly seed: (draw: number) => number;
	readonly tuning?: RaidTuning;
	/**
	 * Its foes touch down on the street to end the cutscene (#1033), then lift
	 * off into play. Absent or false (`?landing=off`): they level out over the
	 * roofs, as before.
	 */
	readonly landing?: boolean;
	/**
	 * How its foes fly in (#1471, core/waves/flight): smooth, standard, or
	 * `rigid` (`?raidflight=rigid`), the three straight legs as before. Absent: smooth.
	 */
	readonly flight?: 'smooth' | 'rigid';
}

/** The cutscene: which hole the wave came through, ms since the blast, where its lead lands. */
export interface RaidScene {
	readonly hole: number;
	readonly ms: number;
	/**
	 * Ms since the blast its hole opens from (#1476, `RAID.openMs`): before it
	 * the wall there is whole, under the explosion. See `openHoles`.
	 */
	readonly openMs: number;
	readonly to: Vec3;
	/** Ms since every foe of the wave landed; null while one is still on its way. */
	readonly landedMs: number | null;
}

export interface Raid {
	readonly seed: number;
	/** Every hole blasted this run, in order: they stay, shut, for the rest of it. */
	readonly holes: readonly CeilingBreach[];
	readonly scene: RaidScene | null;
}

export function createRaid(seed: number): Raid {
	return { seed: seed >>> 0, holes: [], scene: null };
}

/** The pick's own generator: the run's seed and the wave, so a pick never moves with another. */
const draw = (seed: number, wave: number, salt: number) =>
	seeded((seed ^ Math.imul(wave + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)) >>> 0);

const flat = (a: Vec3, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** A stretch of wall a hole can open in: its face, its heading into the hold, and the span along it. */
interface Face {
	readonly heading: Vec3;
	readonly at: (s: number, y: number) => Vec3;
	readonly from: number;
	readonly to: number;
}

/**
 * Every flat stretch of the three walls a hole may open in (#1177), each
 * `margin` and half a hole in from its ends: the hold's corners and the hull's
 * curves alike, so no hole is torn across a curve or beside one.
 */
function faces(hall: RaidHall, t: RaidTuning, useFlats = true): Face[] {
	const pad = t.margin + t.half.z;
	const flats = (useFlats && hall.flats) || {
		end: [[hall.z0, hall.z1]],
		south: [[hall.x0, hall.x1]],
		north: [[hall.x0, hall.x1]]
	};
	const stretch = (spans: readonly WallSpan[], heading: Vec3, at: Face['at']): Face[] =>
		spans
			.map(([a, b]) => ({ heading, at, from: a + pad, to: b - pad }))
			.filter((f) => f.to > f.from);
	return [
		// The far end wall, the doors' (-x): heading down the hold.
		...stretch(flats.end, { x: 1, y: 0, z: 0 }, (s, y) => ({ x: hall.x0, y, z: s })),
		// The two long walls.
		...stretch(flats.south, { x: 0, y: 0, z: 1 }, (s, y) => ({ x: s, y, z: hall.z0 })),
		...stretch(flats.north, { x: 0, y: 0, z: -1 }, (s, y) => ({ x: s, y, z: hall.z1 }))
	];
}

/**
 * Wave `wave`'s hole: high on a flat stretch of wall (#1177) picked by its
 * length, never the window wall, `apart` metres on plan from the doors and every earlier hole. Failing
 * that after many tries, the try farthest from them all.
 */
export function pickHole(
	hall: RaidHall,
	doors: CeilingBreach,
	earlier: readonly CeilingBreach[],
	seed: number,
	wave: number,
	t: RaidTuning = RAID
): CeilingBreach {
	const rnd = draw(seed, wave, 1);
	// No flat stretch long enough anywhere (a hull no city has): the plain walls.
	const flats = faces(hall, t);
	const walls = flats.length ? flats : faces(hall, t, false);
	const total = walls.reduce((sum, f) => sum + (f.to - f.from), 0);
	const y = hall.ceiling - t.under - t.half.y;
	const away = [doors.hole, ...earlier.map((h) => h.hole)];
	let best: { breach: CeilingBreach; d: number } | null = null;
	for (let i = 0; i < 64; i++) {
		let s = rnd() * total;
		const face = walls.find((f) => (s -= f.to - f.from) < 0) ?? walls[walls.length - 1]!;
		const along = face.from + rnd() * (face.to - face.from);
		const hole = face.at(along, y);
		const d = Math.min(...away.map((p) => flat(hole, p)));
		const breach: CeilingBreach = {
			kind: 'wall',
			hole,
			half: { x: 0, y: t.half.y, z: t.half.z },
			heading: face.heading
		};
		if (d >= t.apart) return breach;
		if (!best || d > best.d) best = { breach, d };
	}
	return best!.breach;
}

/** A box's reach in the world, axis-aligned. */
function extent(b: Box) {
	const c = b.center;
	const ax = rotateVector(b.orientation, { x: b.half.x, y: 0, z: 0 });
	const ay = rotateVector(b.orientation, { x: 0, y: b.half.y, z: 0 });
	const az = rotateVector(b.orientation, { x: 0, y: 0, z: b.half.z });
	const r = (k: 'x' | 'y' | 'z') => Math.abs(ax[k]) + Math.abs(ay[k]) + Math.abs(az[k]);
	return {
		x0: c.x - r('x'),
		x1: c.x + r('x'),
		y0: c.y - r('y'),
		y1: c.y + r('y'),
		z0: c.z - r('z'),
		z1: c.z + r('z')
	};
}

/**
 * The street a foe touches down on at (x, z) (#1033): the height of the
 * surface under it there (the street, a kerb, the sidewalk, a raised plaza's
 * top within a step of it), or null when the spot is no place to land: within
 * `footprint` metres on plan something rises more than a step over that
 * surface and below `top` (a car, a planter, a tram beam, a footbridge, a
 * building, a deck overhead), so its feet or its way down would meet it.
 */
export function landingGround(
	o: Occluders,
	x: number,
	z: number,
	top: number,
	t: RaidTuning = RAID
): number | null {
	const floor = floorUnder(o, x, z, o.world.bounds.floorAt(x, z));
	const r = t.footprint;
	// The wide boxes too (#2060): a tram beam is kilometres long, never in the grid. Not the
	// hold's own slabs: its ceiling is always overhead, and bounds keeps a foe off its walls.
	for (const e of boxesNear(o, x, z, r, ~0, { wide: ~LAYER.HOLD })) {
		const b = extent(e.box);
		if (b.y1 <= floor + STEP_UP || b.y0 >= top) continue;
		const dx = Math.max(b.x0 - x, 0, x - b.x1);
		const dz = Math.max(b.z0 - z, 0, z - b.z1);
		if (dx * dx + dz * dz < r * r) return null;
	}
	return floor;
}

/** The street crossings of the city, on plan. */
function crossings(w: RoamWorld): { x: number; z: number }[] {
	const out: { x: number; z: number }[] = [];
	for (const x of w.xs) for (const z of w.zs) out.push({ x, z });
	return out;
}

/** Spot `k` out of a crossing, in `spread`s: the crossing, then along its streets, alternating sides, further out each round. */
function outOf(k: number): { x: number; z: number } {
	if (k <= 0) return { x: 0, z: 0 };
	const ring = Math.ceil(k / 4);
	const side = (k - 1) % 4;
	return side < 2 ? { x: side === 0 ? ring : -ring, z: 0 } : { x: 0, z: side === 2 ? ring : -ring };
}

/** The spots a crossing is searched over for a wave's touch-downs: the crossing and three rounds out. */
const OUT = Array.from({ length: 13 }, (_, k) => outOf(k));

/**
 * Where wave `wave`'s `count` foes land, at `height`: a random street crossing
 * `near` to `far` metres on plan from the hole, `player` from every player, and
 * clear of every depot and bay in `avoid`; the lead on the crossing and the
 * rest `spread` apart along the streets out of it. With no crossing that
 * fits, the rules loosen in turn (the far limit first), so a wave always lands.
 * With `landable` (#1033), every spot must pass it (clear street to touch
 * down on, `landingGround`): a crossing without `count` such spots, the
 * crossing first, does not fit until the last resort.
 */
export function pickLanding(
	w: RoamWorld,
	hole: Vec3,
	/** The player, or everybody in the world (#3031). */
	player: Vec3 | readonly Vec3[],
	avoid: readonly Vec3[],
	seed: number,
	wave: number,
	count: number,
	height: number,
	t: RaidTuning = RAID,
	landable: ((x: number, z: number) => boolean) | null = null
): Vec3[] {
	const players = [player].flat() as readonly Vec3[];
	const offAll = (p: { x: number; z: number }, d: number) => players.every((q) => flat(q, p) >= d);
	const all = crossings(w);
	const clearOf = (p: { x: number; z: number }) =>
		avoid.every((a) => Math.hypot(a.x - p.x, a.z - p.z) >= t.keepOff);
	// The spots out of a crossing a wave lands on: the first `count` landable ones, the crossing first.
	const spots = (p: { x: number; z: number }) => {
		const out: { x: number; z: number }[] = [];
		for (const o of OUT) {
			const q = { x: p.x + o.x * t.spread, z: p.z + o.z * t.spread };
			if (landable && !landable(q.x, q.z)) {
				if (!out.length) return null;
				continue;
			}
			out.push(q);
			if (out.length >= count) return out;
		}
		return null;
	};
	const room = (p: { x: number; z: number }) => !landable || spots(p) !== null;
	const tiers: ((p: { x: number; z: number }) => boolean)[] = [
		(p) => {
			const d = flat(hole, p);
			return d >= t.near && d <= t.far && offAll(p, t.player) && clearOf(p) && room(p);
		},
		(p) => flat(hole, p) >= t.near && offAll(p, t.player) && clearOf(p) && room(p),
		// Too many about for that (#3031): half as far from each, before it is anywhere.
		...(players.length > 1
			? [
					(p: { x: number; z: number }) =>
						flat(hole, p) >= t.near && offAll(p, t.player / 2) && clearOf(p) && room(p)
				]
			: []),
		(p) => flat(hole, p) >= t.near && clearOf(p) && room(p),
		room,
		() => true
	];
	const rnd = draw(seed, wave, 2);
	let spot: { x: number; z: number } | null = null;
	for (const fits of tiers) {
		const ok = all.filter(fits);
		if (ok.length) {
			spot = ok[Math.floor(rnd() * ok.length) % ok.length]!;
			break;
		}
	}
	const at = spot ?? { x: hole.x, z: hole.z };
	const clear = landable ? spots(at) : null;
	return Array.from({ length: count }, (_, k) => {
		const q = clear?.[k];
		if (q) return { x: q.x, y: height, z: q.z };
		// Every foe its own spot (#2010): an eighth once took the seventh's wrap, the lead's own crossing.
		const o = outOf(k);
		return { x: at.x + o.x * t.spread, y: height, z: at.z + o.z * t.spread };
	});
}

/**
 * The first wave's intruder, gone on ahead (#499, guide/entry) to a random
 * crossing rather than the nearest: `clear` metres or more from where the
 * player takes the stick, hidden by the buildings where the grid allows.
 * Null when no crossing is that far (guide/entry's own pick then stands).
 */
export function raidEntrySpot(
	w: RoamWorld,
	from: Vec3,
	clear: number,
	height: number,
	seed: number
): Vec3 | null {
	const far = crossings(w)
		.map((p) => ({ x: p.x, y: height, z: p.z }))
		.filter((p) => Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z) >= clear);
	if (!far.length) return null;
	const hidden = far.filter((p) => !clearLine(w, from, p));
	const pool = hidden.length ? hidden : far;
	const rnd = draw(seed, 0, 3);
	return pool[Math.floor(rnd() * pool.length) % pool.length]!;
}

/** How far past a hole's face, into the hold, a point is. */
const into = (hole: CeilingBreach, p: Vec3) => dot(sub(p, hole.hole), hole.heading);

/**
 * Whether hole `index`'s shutter should be open: a foe of the wave it let in
 * is still to come through or not yet clear of it. Once shut, it stays shut.
 */
export function shutterWanted(
	holes: readonly CeilingBreach[],
	index: number,
	foes: readonly (Lead | null | undefined)[],
	t: RaidTuning = RAID
): boolean {
	const hole = holes[index];
	if (!hole) return false;
	return foes.some(
		(foe) =>
			!!foe?.drop &&
			foe.drop.hole === index &&
			!isDown(foe.health) &&
			(foe.drop.delayMs > 0 || into(hole, foe.position) < t.clear)
	);
}

/** The shutter `dtMs` on, from `shut` (0 open, 1 shut) toward what is wanted. */
export function stepShutter(shut: number, open: boolean, dtMs: number, t: RaidTuning = RAID) {
	return open ? 0 : Math.min(1, shut + dtMs / t.shutMs);
}

/** Whether the cutscene is on: the player's machine is held and the foes hold their fire. */
export function raidWatching(raid: Raid | null | undefined): boolean {
	return !!raid?.scene;
}

/**
 * Whether the raid's cut scene plays (#1599): the scene on, in a world that
 * plays cut scenes (guardian/windowCut `playsCutScenes`, the one check). A
 * world that plays none (multiplayer) keeps the scene as the arrival's
 * timeline, its hole opening and its foes' touchdown as ever, but nobody
 * watches it: no camera, no letterbox, no held stick. The one check the
 * raid's cut scene asks, in core and in the view.
 */
export function raidCut(
	raid: Raid | null | undefined,
	rules: { readonly cutScenes?: boolean }
): boolean {
	return playsCutScenes(rules) && raidWatching(raid);
}

/**
 * The cutscene `dtMs` on: it ends `tailMs` after the last of the wave's foes
 * (those coming through its hole) has landed (touched down on the street,
 * #1033, or levelled out with `?landing=off`), or at `maxMs` whatever happens.
 */
export function stepRaid(
	raid: Raid,
	foes: readonly (Lead | null | undefined)[],
	dtMs: number,
	t: RaidTuning = RAID
): Raid {
	const scene = raid.scene;
	if (!scene) return raid;
	const ms = scene.ms + dtMs;
	// Touched down (#1033), a foe has landed: it stands on the street till the cutscene ends.
	const coming = foes.some(
		(foe) =>
			!!foe?.drop &&
			foe.drop.hole === scene.hole &&
			!isDown(foe.health) &&
			foe.drop.stage !== 'landed'
	);
	const landedMs = coming ? null : (scene.landedMs ?? -dtMs) + dtMs;
	if (ms >= t.maxMs || (landedMs !== null && landedMs >= t.tailMs)) return { ...raid, scene: null };
	return { ...raid, scene: { ...scene, ms, landedMs } };
}

/** The wave just blasted in: its hole kept (the step says `newHole`, #2428), opening once the blast covers it, and the cutscene on. */
export function raidBlast(raid: Raid, hole: CeilingBreach, to: Vec3, t: RaidTuning = RAID): Raid {
	return {
		...raid,
		holes: [...raid.holes, hole],
		scene: { hole: raid.holes.length, ms: 0, openMs: t.openMs, to, landedMs: null }
	};
}

/** Whether hole `index` is open yet (#1476): every hole is, but the cutscene's before its `openMs`. */
export function holeOpen(raid: Raid, index: number): boolean {
	const scene = raid.scene;
	return index < raid.holes.length && !(scene && scene.hole === index && scene.ms < scene.openMs);
}

/**
 * The holes torn open in the walls so far (#1476), in order: the ones the
 * view cuts, fills with space and shutters. The one just blasted joins them
 * only at its `openMs`, under the explosion's full fireball; until then the
 * wall there is whole. The same array as `holes` once every hole is open.
 */
export function openHoles(raid: Raid | null | undefined): readonly CeilingBreach[] {
	if (!raid) return [];
	const scene = raid.scene;
	return scene && !holeOpen(raid, scene.hole) ? raid.holes.slice(0, scene.hole) : raid.holes;
}

const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => ({
	x: a.x + (b.x - a.x) * k,
	y: a.y + (b.y - a.y) * k,
	z: a.z + (b.z - a.z) * k
});

/**
 * The cutscene's camera: first from down the hold, off to one side (toward the
 * hold's middle) and below, watching the hole until the lead crosses the wall;
 * then, driven by how far the lead has flown past the hole (`swing`, #4572),
 * orbiting smoothly round the lead onto the follow shot behind it on its line
 * to its landing and over it (capped under the ceiling girders); and, as it
 * comes down onto the street (#1033), round to look down that street at it.
 * With the boss's `moment` (#1471, core/waves/flight bossMoment, 0 to 1), the
 * eye pushes in on her along its line, about twice as tight, holds, and pulls
 * back out.
 */
export function raidView(
	hole: CeilingBreach,
	to: Vec3,
	lead: Vec3 | null,
	_ms: number,
	t: RaidTuning = RAID,
	moment: number | null = null
): { eye: Vec3; target: Vec3 } {
	const h = hole.heading;
	// Stand off to the side toward the hold's middle, away from the adjacent wall and rounded corner.
	const baseSide = { x: -h.z, y: 0, z: h.x };
	const sideSign = dot(hole.hole, baseSide) > 0 ? -1 : 1;
	const side = { x: baseSide.x * sideSign, y: 0, z: baseSide.z * sideSign };
	const { ahead, side: off, below } = t.vantage;
	const stand = {
		x: hole.hole.x + h.x * ahead + side.x * off,
		y: hole.hole.y - below,
		z: hole.hole.z + h.z * ahead + side.z * off
	};
	if (!lead) return { eye: stand, target: hole.hole };
	// Progress past the wall (#4572): 0 while the lead is still outside, then its distance from the
	// hole (smoothed over the first 5 m in) so perimeter-street flights never turn the camera back.
	const rel = sub(lead, hole.hole);
	const into = dot(rel, h);
	const dist = Math.hypot(rel.x, rel.y, rel.z);
	const progress = into <= 0 ? 0 : dist * smoothstep(0, 5, into);
	const line = { x: to.x - hole.hole.x, y: 0, z: to.z - hole.hole.z };
	// Down under `to` (#1033, touching down), the eye comes round to the street's
	// own line, nearest its flight's, and in over it: the rooftops never block the shot.
	const low = clamp((to.y - lead.y) / Math.max(1, to.y - t.low), 0, 1);
	const along =
		Math.abs(line.x) >= Math.abs(line.z)
			? { x: Math.sign(line.x) || 1, z: 0 }
			: { x: 0, z: Math.sign(line.z) || 1 };
	const n0 = Math.hypot(line.x, line.z) || 1;
	const dir0 = { x: line.x / n0, y: 0, z: line.z / n0 };
	const mix = {
		x: dir0.x + (along.x - dir0.x) * low,
		z: dir0.z + (along.z - dir0.z) * low
	};
	const n = Math.hypot(mix.x, mix.z) || 1;
	const dir = { x: mix.x / n, y: 0, z: mix.z / n };
	// Lean the follow offset inward toward the hold so a flight along a wall never pushes the eye out.
	const across0 = { x: -dir0.z, y: 0, z: dir0.x };
	const acrossSign = dot(across0, h) < 0 ? -1 : 1;
	const across = { x: -dir.z * acrossSign, y: 0, z: dir.x * acrossSign };
	const back = t.follow.back + (t.street.back - t.follow.back) * low;
	const up = t.follow.up + (t.street.up - t.follow.up) * low;
	const aside = t.follow.side * (1 - low);
	const behind = {
		x: lead.x - dir.x * back + across.x * aside,
		y: Math.min(lead.y + up, hole.hole.y + t.overHole),
		z: lead.z - dir.z * back + across.z * aside
	};
	const k = smoothstep(t.swing[0], t.swing[1], progress);
	const aim = smoothstep(0, t.aim, progress);
	const target = aim <= 0 ? hole.hole : aim >= 1 ? lead : lerp(hole.hole, lead, aim);
	let eye: Vec3;
	if (k <= 0) {
		eye = stand;
	} else if (k >= 1) {
		eye = behind;
	} else {
		// Orbit round `target` in the (h, side) plane so the eye never cuts through the lead.
		// Pick the swing side once from (hole, to) so a ±π wrap never flips the orbit mid-flight.
		const follow0 = {
			x: -dir0.x * t.follow.back + across0.x * acrossSign * t.follow.side,
			y: 0,
			z: -dir0.z * t.follow.back + across0.z * acrossSign * t.follow.side
		};
		const swingPos = dot(follow0, side) >= 0;
		const v0 = sub(stand, target);
		const v1 = sub(behind, target);
		const h0 = dot(v0, h),
			s0 = dot(v0, side);
		const h1 = dot(v1, h),
			s1 = dot(v1, side);
		const r0 = Math.hypot(h0, s0);
		const r1 = Math.hypot(h1, s1);
		const a0 = Math.atan2(s0, h0);
		const a1 = Math.atan2(s1, h1);
		let da = a1 - a0;
		if (swingPos) {
			while (da < -Math.PI * 0.5) da += Math.PI * 2;
			while (da > Math.PI * 1.5) da -= Math.PI * 2;
		} else {
			while (da > Math.PI * 0.5) da -= Math.PI * 2;
			while (da < -Math.PI * 1.5) da += Math.PI * 2;
		}
		const a = a0 + da * k;
		const r = r0 + (r1 - r0) * k;
		const dy = v0.y + (v1.y - v0.y) * k;
		const rh = Math.cos(a) * r;
		const rs = Math.sin(a) * r;
		eye = {
			x: target.x + h.x * rh + side.x * rs,
			y: target.y + dy,
			z: target.z + h.z * rh + side.z * rs
		};
	}
	// Her moment (#1471): in along the eye's line toward her, and back out.
	const zoom = momentZoom(moment);
	return { eye: zoom === 1 ? eye : lerp(lead, eye, zoom), target };
}

/** Raids (#834): on for everyone (#1082); `?raids=off` is the kill switch, the waves through the doors as before. */
export function pickRaids(search: string): boolean {
	const raw = new URLSearchParams(search).get('raids')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** Touchdown (#1033): on with the wave cutscenes; `?landing=off` keeps their hover end. */
export function pickTouchdown(search: string): boolean {
	const raw = new URLSearchParams(search).get('landing')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** The most raid holes `?shotholes=` stages. */
export const SHOT_HOLES_MAX = 4;

/** `?shotholes=N` (#1398, capture only; `view`): N raid holes already blasted, 1 to SHOT_HOLES_MAX, else none. */
export function shotHoles(search: string): number {
	const n = Number(new URLSearchParams(search).get('shotholes'));
	return Number.isInteger(n) && n > 0 ? Math.min(n, SHOT_HOLES_MAX) : 0;
}

/**
 * The run with `count` raid holes already blasted (#1398, for `npm run shot`):
 * the holes waves 1 on would tear, as `pickHole` picks them from the run's
 * raid seed, and no foe or cutscene with them. A run without raids, or with
 * no way in through a wall, is left as it was.
 */
export function stageHoles<R extends { readonly raid?: Raid | null; readonly draw?: number }>(
	run: R,
	raid: RaidRules | null | undefined,
	doors: CeilingBreach | null | undefined,
	count: number
): R {
	if (!raid || !doors || doors.kind !== 'wall' || count <= 0) return run;
	// A run with no raid of its own takes the next seed in its sequence (#1980), as one would.
	const draw = run.draw ?? 0;
	const base = run.raid ?? createRaid(raid.seed(draw));
	const holes = [...base.holes];
	for (let wave = 1; holes.length < base.holes.length + count; wave++)
		holes.push(pickHole(raid.hall, doors, holes, base.seed, wave, raid.tuning));
	return { ...run, raid: { ...base, holes }, ...(run.raid ? {} : { draw: draw + 1 }) };
}
