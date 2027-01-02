/**
 * The pilot's hand blaster (#2896, the Earth town; the design is #2734 and
 * #2746): a small gun for getting in somewhere and picking a moment, not for
 * winning a fight. David: mostly to get an Invid's attention, and "to break
 * crates and to shoot open windows, shoot open glass so they can jump through."
 *
 * - **One shot a press.** Holding the button fires nothing more.
 * - **It heats as the Veritech's gun does** ("we can just kind of keep that
 *   model"): core/meters' charge, refill and overheat lock, with numbers of its own.
 *   It costs no protoculture.
 * - **It aims down the middle of the shoulder camera**, from the hip, whatever
 *   the other hand holds.
 * - **Each shot is a small ping** (`RunStep.blaster.ping`): where it was fired
 *   and how far it can be felt. Who feels it is theirs to say (#2898).
 *
 * Its round stops on what the pilot walks into (./world): walls, floors,
 * furniture, cars, trees, crates. A broken window lets it through, and so does a
 * home's open doorway (#3498) and the hole in a hurt one's roof (#3544).
 *
 * Engine-free, on the run's fixed steps, loaded with the on-foot code. Every
 * number is a pacing guess, not yet seen by David.
 */
import type { CameraZoom } from '../camera/zoom';
import type { Pane } from '../city/glass';
import { rayBox, type Box } from '../collision/proxy';
import { add, clamp, dot, length, scale, sub, type Vec3 } from '../math';
import {
	gunCharged,
	spendRounds,
	stepGunCharge,
	stepGunLock,
	type GunCue,
	type GunMeter
} from '../meters/meters';
import { footCamera, footReach } from './camera';
import type { FootSurroundings } from './exit';
import {
	atRoofHole,
	crossesPane,
	cutOpenings,
	OPENING,
	standsOpen,
	type PaneIndex,
	type RoofHole
} from './openWindows';
import { lookFrom, rightOf, turnBetween, type Pilot, type PilotTuning } from './pilot';

export const BLASTER = {
	/** Its charge (core/meters): this many shots, then it locks until it has cooled whole. */
	gun: {
		base: 6,
		roundsPerTick: 1,
		refillDelayMs: 600,
		refillPerSecond: 2,
		locks: true as boolean
	},
	/** Ms between two shots, however fast the button is pressed. */
	gapMs: 220,
	/**
	 * What a shot takes off a foe (core/combat/damage: a battle pod or a Scout has
	 * 6): under the gun pod's round, so ten whole charges to bring one down.
	 */
	damage: 0.1,
	/** Metres: past this a round is spent. */
	range: 80,
	/** Metres a second its bolt flies. */
	speed: 160,
	/**
	 * Metres round the pilot a shot can be felt (#2898): one fan page has a Scout
	 * sense a rifle at a quarter of a Cyclone's 120 m (Canon.md, on #2746).
	 */
	ping: 30,
	/** Ms the pilot keeps it held out after a shot, squared up to the look, before the arm comes down. */
	outMs: 1100,
	/** Where the bolt leaves the hand, from the pilot's head (m). */
	muzzle: { right: 0.25, down: 0.3, ahead: 0.6 }
} as const;

export type BlasterTuning = typeof BLASTER;

/** The blaster in the run (`Run.blaster`): absent until the first press. */
export interface Blaster extends GunMeter {
	/** Ms until it may fire again. */
	readonly waitMs: number;
	/** Shots fired so far. */
	readonly fired: number;
}

/** One shot: where its bolt goes and what it meets. */
export interface BlasterShot {
	/** The muzzle, where the bolt is drawn from. */
	readonly from: Vec3;
	readonly to: Vec3;
	readonly travelMs: number;
	/** `target`: a foe's body (`body`). */
	readonly lands: 'target' | 'world' | 'none';
	/** The intact pane it breaks. Absent: something else, or nothing. */
	readonly pane?: string;
	/** The foe it struck, by its place in the bodies `traceBlaster` was given. Absent: none. */
	readonly body?: number;
	/** A standing tree stopped it, the armour's only (#3988, city/street): `to` is on the tree. Absent: none did. */
	readonly tree?: true;
}

export function createBlaster(t: BlasterTuning = BLASTER): Blaster {
	return { gun: { level: t.gun.base, max: t.gun.base }, gunIdleMs: null, waitMs: 0, fired: 0 };
}

/** Whether it is held out: a shot not long ago. */
export const blasterOut = (b: Blaster | undefined, t: BlasterTuning = BLASTER): boolean =>
	!!b && b.gunIdleMs !== null && b.gunIdleMs < t.outMs;

/** `pilot` turned toward the look, standing or not, as moving does (./pilot): the gun arm points where they look. */
export function squareUp(pilot: Pilot, tuning: PilotTuning, dtMs: number): Pilot {
	const gap = turnBetween(pilot.facing, pilot.yaw);
	if (Math.abs(gap) < 1e-6) return pilot;
	const most = (tuning.turnRate * dtMs) / 1000;
	return { ...pilot, facing: pilot.facing + clamp(gap, -most, most) };
}

/** One fixed step of it: whether a `press` fires, and its heat. `ready`: the pilot has a hand for it. */
export function stepBlaster(
	b: Blaster,
	press: boolean,
	ready: boolean,
	dtMs: number,
	t: BlasterTuning = BLASTER
): { readonly blaster: Blaster; readonly fires: boolean; readonly cue: GunCue } {
	const waitMs = Math.max(0, b.waitMs - dtMs);
	// A hair of slack, as the gun pod's rate has: a gap is whole steps of 60 Hz.
	const fires = press && ready && b.waitMs <= 1e-6 && gunCharged(b, t);
	const spent = stepGunCharge(spendRounds(b, fires ? 1 : 0, t), fires, dtMs, t);
	const { meters, cue } = stepGunLock(spent, press, fires ? 1 : 0, ready, t);
	if (fires)
		return { blaster: { ...meters, waitMs: t.gapMs - dtMs, fired: b.fired + 1 }, fires, cue };
	return { blaster: waitMs === meters.waitMs ? meters : { ...meters, waitMs }, fires, cue };
}

/** How many broken windows and open doorways one round may go through: in one, out another, and into the next house. */
const MOST = 3;
/** A window is what a round met when its glass is this near (m) the wall it struck: the wall's thickness, and a hair. */
const IN_WALL = 0.4;

/** Where the round along `dir` from `from` first meets one of `boxes` (m), up to `max`; null for none. One it starts in is no obstacle. */
function firstHit(boxes: readonly Box[], from: Vec3, dir: Vec3, max: number): number | null {
	let best: number | null = null;
	for (const b of boxes) {
		const d = rayBox(b, from, dir, best ?? max);
		if (d !== null && d > 1e-6) best = d;
	}
	return best;
}

export interface Met {
	readonly at: Vec3;
	readonly lands: BlasterShot['lands'];
	readonly pane?: string;
	readonly body?: number;
}

/** Where a round from `from` along `dir` ends within `max` metres, through whatever windows are gone, doorways stand open and `roofs` have holes. */
function flight(
	from: Vec3,
	dir: Vec3,
	max: number,
	world: FootSurroundings,
	bodies: readonly Box[],
	crossed: readonly { readonly pane: Pane; readonly t: number; readonly open: boolean }[],
	roofs: readonly RoofHole[] = []
): Met {
	const open = crossed.filter((c) => c.open).map((c) => c.pane);
	const end = add(from, scale(dir, max));
	let gone = 0;
	/** The building's shell it last went through at an opening, and where. */
	let shell: { readonly box: Box; readonly at: Vec3 } | null = null;
	for (let n = 0; n <= MOST; n++) {
		const o = add(from, scale(dir, gone));
		// From inside a building the world is its rooms, from outside its shell (./world near).
		const boxes = cutOpenings(
			world.near(o.x, o.z, max - gone, Math.min(o.y, end.y), Math.max(o.y, end.y)),
			open,
			0
		);
		// No rooms in place of the shell it is now in: a fallen building's rubble has no openings (#3498).
		if (shell && boxes.includes(shell.box)) return { at: shell.at, lands: 'world' };
		const d = firstHit(boxes, o, dir, max - gone);
		// A foe in the way of it, before whatever is behind them.
		const struck = firstHit(bodies, o, dir, d ?? max - gone);
		if (struck !== null) {
			const body = bodies.findIndex((b) => rayBox(b, o, dir, struck) === struck);
			return { at: add(from, scale(dir, gone + struck)), lands: 'target', body };
		}
		if (d === null) return { at: end, lands: 'none' };
		const t = gone + d;
		const at = add(from, scale(dir, t));
		// Its shell met at the hole in its roof (#3544): on from just over it, where its rooms stand.
		if (n < MOST && atRoofHole(roofs, at)) {
			const box = boxes.find((b) => rayBox(b, o, dir, d) === d);
			if (box) {
				shell = { box, at };
				gone = Math.max(gone, t - 0.02);
				continue;
			}
		}
		const through = crossed.find(
			({ pane }) =>
				Math.abs((at.x - pane.x) * pane.out[0] + (at.z - pane.z) * pane.out[1]) <= IN_WALL
		);
		if (!through) return { at, lands: 'world' };
		if (!through.open)
			return { at: add(from, scale(dir, through.t)), lands: 'world', pane: through.pane.id };
		// A shell met at a window that is gone: on from just inside it, where its rooms stand.
		if (t < through.t - 1e-3 || n === MOST) return { at, lands: 'world' };
		const box = boxes.find(
			(b) => Math.min(b.half.x, b.half.z) > OPENING.thin && rayBox(b, o, dir, d) === d
		);
		// A wall has its opening cut already: what it met is the frame's side, or a room's wall behind (#3532).
		if (!box) return { at, lands: 'world' };
		shell = { box, at };
		gone = t + 0.02;
	}
	return { at: end, lands: 'none' };
}

/** The round fired straight along `dir` from `hand`, `ahead` m past which the muzzle is, by no eye's line: the Cyclone's (#3270). It breaks no window, but goes in where one is gone, a doorway stands open (#3498) or a roof has a hole (#3544). */
export function traceStraight(
	hand: Vec3,
	dir: Vec3,
	ahead: number,
	world: FootSurroundings,
	bodies: readonly Box[],
	t: BlasterTuning,
	windows: PaneIndex | null = null,
	broken: ReadonlySet<string> | null = null
): BlasterShot {
	const open = crossings(windows, broken, t.range, hand, dir).filter((c) => c.open);
	const { at: to, ...met } = flight(hand, dir, t.range, world, bodies, open, windows?.roofs);
	const from = add(hand, scale(dir, Math.min(ahead, length(sub(to, hand)))));
	return { from, to, travelMs: (length(sub(to, from)) / t.speed) * 1000, ...met };
}

/** The windows and open doorways a line from `o` along `d` crosses within `range`, the nearest first, and whether each lets it by. */
const crossings = (
	windows: PaneIndex | null,
	broken: ReadonlySet<string> | null,
	range: number,
	o: Vec3,
	d: Vec3
) =>
	[...(windows?.all ?? []), ...(windows?.doors ?? [])]
		.flatMap((pane) => {
			const at = crossesPane(pane, o, d);
			return at === null || at > range ? [] : [{ pane, t: at, open: standsOpen(pane, broken) }];
		})
		.sort((a, b) => a.t - b.t);

/** Whether what a line from `from` along `dir` meets `t` m on, it meets at a window that is gone or an open doorway (#3543). */
export const opensAt = (
	windows: PaneIndex,
	broken: ReadonlySet<string> | null,
	from: Vec3,
	dir: Vec3,
	t: number
): boolean =>
	crossings(windows, broken, t + IN_WALL, from, dir).some((c) => c.open && c.t > t - IN_WALL);

/** A laser fired along `dir` from `from` (#3424): what it meets within `range`, as a round would, `broken` windows, open doorways and the holes in roofs no wall to it. */
export const traceBeam = (
	from: Vec3,
	dir: Vec3,
	range: number,
	world: FootSurroundings,
	windows: PaneIndex | null,
	broken: ReadonlySet<string> | null,
	bodies: readonly Box[]
): Met =>
	flight(
		from,
		dir,
		range,
		world,
		bodies,
		crossings(windows, broken, range, from, dir),
		windows?.roofs
	);

/**
 * The round `pilot` fires now, through `world` and its windows, `broken` ones
 * open. Its line is the middle of the shoulder camera's view (./camera), from
 * the pilot on; the round goes from the hand to what stands there, or to
 * whatever it meets first, the foes' `bodies` among it. `side`: the hand it is in, 1 the right, -1 the left.
 */
export function traceBlaster(
	pilot: Pilot,
	tuning: PilotTuning,
	world: FootSurroundings,
	windows: PaneIndex | null,
	broken: ReadonlySet<string> | null,
	bodies: readonly Box[] = [],
	side: 1 | -1 = 1,
	t: BlasterTuning = BLASTER,
	/** The doorways the camera is kept from too (#3288, FootSurroundings `doorways`). */
	doorways: readonly Box[] = [],
	/** The player's camera zoom (#3396): the shoulder eye's distance, or the head's own view. */
	zoom?: CameraZoom,
	/** Metres further back than `SHOULDER.back` (#4578: the Cyclone armour's jump camera). */
	further = 0
): BlasterShot {
	const { head, dir } = lookFrom(pilot, tuning);
	const across = rightOf(pilot.yaw);
	const m = t.muzzle;
	// The hand's height at the pilot's own middle: always clear of walls, where the muzzle may be in one.
	const hand = { x: head.x, y: head.y - m.down, z: head.z };
	const from = add(
		{ x: hand.x + across.x * m.right * side, y: hand.y, z: hand.z + across.z * m.right * side },
		scale(dir, m.ahead)
	);
	const crossing = (o: Vec3, d: Vec3) => crossings(windows, broken, t.range, o, d);
	// What the reticle is on: in first person from the head, else along the shoulder camera's
	// screen-centre line (`eye -> target`, #4578).
	let start: Vec3;
	let aimDir = dir;
	if (zoom?.firstPerson) start = head;
	else {
		const p = pilot.position;
		const { reach, up, down } = footReach(tuning, zoom, further);
		const near = world.near(
			p.x,
			p.z,
			Math.max(5, reach),
			p.y - down,
			p.y + Math.max(tuning.height + 4, up)
		);
		const { eye, target } = footCamera(pilot, null, 0, tuning, near, doorways, further, zoom);
		const toTarget = sub(target, eye);
		const span = length(toTarget);
		if (span > 1e-6) aimDir = scale(toTarget, 1 / span);
		start = add(eye, scale(aimDir, Math.max(0, dot(sub(head, eye), aimDir))));
	}
	const aimed = flight(
		start,
		aimDir,
		t.range,
		world,
		bodies,
		crossing(start, aimDir),
		windows?.roofs
	);
	// ...and the round's own way there from the hand, a hair past it so it lands on it.
	const way = sub(aimed.at, hand);
	const far = length(way);
	if (far < 1e-3) return { from, to: aimed.at, travelMs: 0, lands: 'world' };
	const line = scale(way, 1 / far);
	const reach = aimed.lands === 'none' ? far : far + 0.5;
	const { at: to, ...met } = flight(
		hand,
		line,
		reach,
		world,
		bodies,
		crossing(hand, line),
		windows?.roofs
	);
	return { from, to, travelMs: (length(sub(to, from)) / t.speed) * 1000, ...met };
}
