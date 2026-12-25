/**
 * The Destroid strike as a cutscene (#1030), engine-free. David, 2026-12-12:
 * "when the destructoid comes out that should be a cut scene. industrial
 * floor hatch shown on the street somewhere far away from the action, it
 * opens up revealing a lift. lift comes up with the destructoid, it turns a
 * few steps and fires a volley. from somewhere else in the city we see the
 * volley firing across from 1 area of the city to the other. then we show the
 * screen shaking and the explosions in the area of the enemy. then with the
 * barrel of the guns of the destructoid smoking, the lift begins to lower and
 * the cutscene is over".
 *
 * `leadMs` after the beacon is planted, the cut starts, in six shots
 * (`cutShot`), each with its own camera (`cutView`):
 *
 * 1. `hatch`: the floor hatch (core/beacon/hatch) far off in a street; its
 *    doors part on the lift's shaft.
 * 2. `lift`: from low on the street, the lift brings the Monster up.
 * 3. `fire`: over its shoulder, it turns a few steps to face what it fires at
 *    (the middle of where its volley lands, #1282: the marked area
 *    (footfalls on core/beacon/gait's stride), settles, and fires the volley.
 * 4. `cross`: from high over a third point, the rounds arc across the city.
 * 5. `impact`: at the marked area, the rounds land (the strike's damage,
 *    unchanged from #927: core/run `strike`), the screen shaking.
 * 6. `down`: back on the Monster, its barrels smoking (`cutMuzzles`); the lift
 *    lowers it and the hatch shuts. Control returns.
 *
 * Through the cut the player is held as a raid's cutscene holds them
 * (core/run), under the same letterbox (#834, #849 C), and the foes are held
 * where they stand, guns quiet: the targets the volley is fired at are where
 * they were when the cut began. A press skips to the end with the outcome
 * applied. `?destroidcut=off` brings back the walk-out strike.
 *
 * Every number in DESTROID_CUT is a pacing guess (taste:pacing, Taste.md),
 * not yet seen by David.
 */
import { CITY } from '../city/layout';
import { smoothstep, type Vec3 } from '../math';
import {
	BEACON,
	type Beacon,
	type BeaconTuning,
	type DestroidPose,
	destroidPose,
	headingTo,
	mountAt,
	MUZZLES,
	type Muzzles,
	type Strike
} from './beacon';
import { HATCH, type HatchSite } from './hatch';
import { SHAFT, turnedShaft, type LiftShaft } from '../spacy/shaft';

export const DESTROID_CUT = {
	/** From the plant to the cut (ms): the marks show over the foes from the roof first. */
	leadMs: 1200,
	/** Shot 1: the doors start to part this far in (ms), and take this long. */
	openAt: 500,
	openMs: 1500,
	/** Shot 2 starts this far in (ms): the lift's ride, this long. */
	liftAt: 2300,
	liftMs: 3200,
	/** The Monster's soles start this far under the street (m): the shaft's depth. */
	depth: 27,
	/** Shot 3: its turn to face its aim, this long (ms), in this many strides. */
	turnMs: 2400,
	steps: 3,
	/** Its first heading is its aim's turned this far (radians): "it turns a few steps". */
	turnBy: 1.4,
	/** It settles this long (ms) before the first round leaves. */
	settleMs: 700,
	/**
	 * The rounds stay in the air this many times as long as the walk-out's
	 * (BEACON shellMs, missileMs): across the city they cross in shot 4 and
	 * land in shot 5. Where they land and what they do are unchanged.
	 */
	flight: 1.6,
	/** Shot 4 starts this long (ms) after the first round leaves, and lasts this long. */
	crossAfter: 800,
	crossMs: 2100,
	/** Shot 5 holds at least this long (ms), and this long past the last round's landing. */
	impactMin: 2000,
	impactTail: 1100,
	/** Shot 6: the barrels smoke this long (ms) before the lift lowers it... */
	smokeMs: 1700,
	/** ...it rides down this long (ms)... */
	lowerMs: 3000,
	/** ...and the doors close over it this long (ms): the cut ends. */
	closeMs: 1300
} as const;

export type CutTuning = { readonly [K in keyof typeof DESTROID_CUT]: number };

/** The kill switch: `?destroidcut=off` (or 0, false) plays the #927 walk-out strike. */
export function destroidCutOn(search: string): boolean {
	const word = new URLSearchParams(search).get('destroidcut')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return word !== 'off' && word !== '0' && word !== 'false';
}

/** The six shots, in order. */
export type CutShot = 'hatch' | 'lift' | 'fire' | 'cross' | 'impact' | 'down';
export const CUT_SHOTS: readonly CutShot[] = ['hatch', 'lift', 'fire', 'cross', 'impact', 'down'];

/** When each shot starts, on the run's clock; and the lift's beats in shot 6, and the end. */
export interface CutTimes {
	readonly hatch: number;
	readonly lift: number;
	/** The lift is up: the turn starts. */
	readonly up: number;
	readonly fire: number;
	readonly cross: number;
	readonly impact: number;
	readonly down: number;
	readonly lower: number;
	readonly lowered: number;
	readonly end: number;
}

/** The fire time of a cut that starts at `at`: when the strike's first round leaves. */
export function cutFireAt(at: number, c: CutTuning = DESTROID_CUT): number {
	return at + c.liftAt + c.liftMs + c.turnMs + c.settleMs;
}

/** The cut's beats for strike `s`. Before the volley leaves, shot 6 is reckoned on a full volley. */
export function cutTimes(
	s: Strike,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON
): CutTimes {
	const at = s.cut?.at ?? s.outAt;
	const up = at + c.liftAt + c.liftMs;
	const fire = s.fireAt;
	// It held fire (#1282): no rounds to watch cross or land, straight to shot 6.
	const cross = s.held ? fire : fire + c.crossAfter;
	const impact = s.held ? fire : cross + c.crossMs;
	const last = s.rounds.length
		? Math.max(...s.rounds.map((r) => r.landAt))
		: fire + (t.maxRounds - 1) * t.spacingMs + t.shellMs * c.flight;
	const down = s.held ? fire : Math.max(impact + c.impactMin, last + c.impactTail);
	const lower = down + c.smokeMs;
	const lowered = lower + c.lowerMs;
	return {
		hatch: at,
		lift: at + c.liftAt,
		up,
		fire,
		cross,
		impact,
		down,
		lower,
		lowered,
		end: lowered + c.closeMs
	};
}

/** The shot at `clock`, or null outside the cut (or for a strike with none). */
export function cutShot(
	s: Strike,
	clock: number,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON
): CutShot | null {
	if (!s.cut) return null;
	const k = cutTimes(s, c, t);
	if (clock < k.hatch || clock >= k.end) return null;
	if (clock < k.lift) return 'hatch';
	if (clock < k.up) return 'lift';
	if (clock < k.cross) return 'fire';
	if (clock < k.impact) return 'cross';
	if (clock < k.down) return 'impact';
	return 'down';
}

/** Whether the beacon's cut holds the player now: planted, its strike a cut, and the cut running. */
export function cutWatching(
	b: Beacon | null | undefined,
	clock: number,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON
): boolean {
	const s = b?.phase === 'planted' ? b.strike : null;
	return !!s && cutShot(s, clock, c, t) !== null;
}

/**
 * The planted beacon's strike made a cut (#1030), up through `hatch`: it
 * starts `leadMs` after the plant, and the volley leaves on the cut's beat.
 * The Monster comes up facing `turnBy` off its aim (#1282), on the side the
 * seed picks, and turns to it.
 */
export function withCut(b: Beacon, hatch: HatchSite, c: CutTuning = DESTROID_CUT): Beacon {
	const s = b.strike;
	if (b.phase !== 'planted' || !s || !b.planted) return b;
	const at = b.planted.clock + c.leadMs;
	const side = (Math.round(b.planted.clock / 16) + b.planted.building) % 2 ? 1 : -1;
	return {
		...b,
		strike: {
			...s,
			from: hatch.at,
			post: hatch.at,
			outAt: at,
			fireAt: cutFireAt(at, c),
			cut: { at, yaw: hatch.yaw, turn: side * c.turnBy }
		}
	};
}

/** The beacon's tuning for the cut's volley: its rounds `flight` times as long in the air. */
export function cutFlight(t: BeaconTuning, c: CutTuning = DESTROID_CUT): BeaconTuning {
	return { ...t, shellMs: t.shellMs * c.flight, missileMs: t.missileMs * c.flight };
}

/** `s` pushed `ms` later on the clock: a raid's cutscene holds the beacon's strike as it holds the rest. */
export function strikeDelayed(s: Strike, ms: number): Strike {
	return {
		...s,
		outAt: s.outAt + ms,
		fireAt: s.fireAt + ms,
		backAt: s.backAt === null ? null : s.backAt + ms,
		rounds: s.rounds.map((r) => ({ ...r, launchAt: r.launchAt + ms, landAt: r.landAt + ms })),
		...(s.cut ? { cut: { ...s.cut, at: s.cut.at + ms } } : {})
	};
}

const turnOf = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * The Monster at `clock` in the cut: under the street until the lift brings
 * it up, turning on its strides, standing to fire, and riding down again;
 * null once it is down and the doors are shutting.
 */
export function cutPose(
	s: Strike,
	/** Unread since #1282: it faces its aim, never the beacon. */
	_beacon: Vec3,
	clock: number,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON
): DestroidPose | null {
	const cut = s.cut;
	if (!cut) return null;
	const k = cutTimes(s, c, t);
	if (clock < k.hatch || clock >= k.lowered) return null;
	let sinceShot = Infinity;
	for (const r of s.rounds) if (r.launchAt <= clock) sinceShot = clock - r.launchAt;
	// What it fires at (#1282), and the heading it comes up at, `turn` off it.
	// No target seen: down its hatch's street, never at the beacon.
	const face = s.aim ? headingTo(s.post, s.aim) : cut.yaw;
	const from = face + cut.turn;
	const rise =
		clock < k.lower ? smoothstep(k.lift, k.up, clock) : 1 - smoothstep(k.lower, k.lowered, clock);
	const at = { x: s.post.x, y: s.post.y - c.depth * (1 - rise), z: s.post.z };
	const turn = Math.min(1, Math.max(0, (clock - k.up) / c.turnMs));
	const turning = clock >= k.up && clock < k.up + c.turnMs;
	return {
		at,
		yaw: from + turnOf(from, face) * smoothstep(0, 1, turn),
		walked: c.steps * t.stride * turn,
		walking: turning ? 1 : 0,
		sinceShot
	};
}

/** The Destroid at `clock`, either way: the cut's (#1030) or the walk-out's (#927). */
export function strikePose(
	s: Strike,
	beacon: Vec3,
	clock: number,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON
): DestroidPose | null {
	return s.cut ? cutPose(s, beacon, clock, c, t) : destroidPose(s, beacon, clock, t);
}

/** The strike is over: the cut has ended, or (walk-out) the Destroid has walked back out of sight. */
export function cutOver(
	s: Strike,
	clock: number,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON
): boolean {
	const done = s.held || (s.rounds.length > 0 && s.landed >= s.rounds.length);
	return !!s.cut && done && clock >= cutTimes(s, c, t).end;
}

/**
 * The hatch's shaft (#1747): its opening on plan, turned to its street, from
 * the street down to a floor under the deck's underside at its lowest stop
 * (`depth` under the street).
 */
export function hatchShaft(
	at: Vec3,
	yaw: number,
	c: CutTuning = DESTROID_CUT,
	h: { readonly wide: number; readonly long: number } = HATCH
): LiftShaft {
	return turnedShaft(at, yaw, h.wide, h.long, at.y, at.y - c.depth - SHAFT.deck - SHAFT.under);
}

/**
 * The hatch at `clock`: how far its doors stand open (0 shut, 1 open), the
 * lift's deck under the Monster's soles (m, its top), and the shaft the deck
 * rides (#1747, core/spacy/shaft: the hangar lift's, the hatch's opening on
 * plan, down past the deck's lowest stop). Null outside the strike or for a
 * walk-out strike.
 */
export function hatchAt(
	s: Strike,
	clock: number,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON
): { at: Vec3; yaw: number; open: number; deck: number; shaft: LiftShaft } | null {
	if (!s.cut) return null;
	const k = cutTimes(s, c, t);
	if (clock >= k.end) return null;
	const opening = smoothstep(k.hatch + c.openAt, k.hatch + c.openAt + c.openMs, clock);
	const open = clock < k.lowered ? opening : 1 - smoothstep(k.lowered, k.end, clock);
	const pose = cutPose(s, s.post, clock, c, t);
	return {
		at: s.post,
		yaw: s.cut.yaw,
		open,
		deck: pose ? pose.at.y : s.post.y - c.depth,
		shaft: hatchShaft(s.post, s.cut.yaw, c)
	};
}

/**
 * The Monster's four 406 mm muzzles at `pose` (core/beacon MUZZLES, #1282):
 * where shot 6's smoke curls from, the same tips its shells left.
 */
export function cutMuzzles(pose: DestroidPose, m: Muzzles = MUZZLES): Vec3[] {
	return m.cannons.map((c) => mountAt(pose.at, pose.yaw, c));
}

/** The hold the cross shot's eye keeps inside, on plan and under the ceiling. */
export interface CutHall {
	readonly x0: number;
	readonly x1: number;
	readonly z0: number;
	readonly z1: number;
	readonly ceiling: number;
}

const HALL: CutHall = { x0: CITY.x0, x1: CITY.x1, z0: CITY.z0, z1: CITY.z1, ceiling: CITY.ceiling };

/** The cameras' stands (m). Taste guesses (pacing), not yet seen by David. */
export const CUT_VIEW = {
	/** Shot 1: down the hatch's street, high, pushing in. */
	hatch: { from: 72, to: 50, up: 30 },
	/** Shot 2: the other way down the street, low on it. */
	lift: { back: 40, up: 2.5, look: 13 },
	/** Shot 3: low down the street on the side away from the beacon, looking up at it. */
	fire: { back: 58, up: 5, look: 17 },
	/** Shot 4: out from the line between the hatch and the target, high. */
	cross: { off: 0.7, offMin: 280, offMax: 520, up: 170, look: 60, pad: 60 },
	/** Shot 5: back from the impact toward the hatch, and over it. */
	impact: { back: 125, side: 40, up: 48 },
	/**
	 * Shot 5's other stands, tried when a building hides the landings (#3076,
	 * `impactStand`): this many turns round the target, at these heights (m) and
	 * shares of its distance. One is good enough with this share of the landings in sight.
	 */
	stand: { enough: 0.7, turns: 24, ups: [48, 80, 115], reaches: [1, 0.6] },
	/** Shot 6: down the street on the beacon's side, over its guns. */
	down: { ahead: 78, up: 24, look: 17 }
} as const;

export type CutViewTuning = typeof CUT_VIEW;

const add = (a: Vec3, x: number, y: number, z: number): Vec3 => ({
	x: a.x + x,
	y: a.y + y,
	z: a.z + z
});

/**
 * The cut's camera at `clock` (#1030): an eye and what it looks at, for the
 * shot then (`cutShot`); null outside the cut.
 */
export function cutView(
	s: Strike,
	beacon: Vec3,
	clock: number,
	c: CutTuning = DESTROID_CUT,
	t: BeaconTuning = BEACON,
	v: CutViewTuning = CUT_VIEW,
	hall: CutHall = HALL
): { eye: Vec3; target: Vec3 } | null {
	const shot = cutShot(s, clock, c, t);
	const cut = s.cut;
	if (!shot || !cut) return null;
	const k = cutTimes(s, c, t);
	const h = s.post;
	const ux = Math.sin(cut.yaw),
		uz = Math.cos(cut.yaw);
	// Its shoulder is on the side away from what it fires at (#1282): its aim, else the beacon.
	const look = s.aim ?? beacon;
	const face = Math.atan2(look.x - h.x, look.z - h.z);
	const fx = Math.sin(face),
		fz = Math.cos(face);
	// Down the street on the side toward its aim (+1) or away from it.
	const toward = ux * fx + uz * fz >= 0 ? 1 : -1;
	const pose = cutPose(s, beacon, clock, c, t);
	const soles = pose?.at.y ?? h.y - c.depth;
	switch (shot) {
		case 'hatch': {
			const d = v.hatch.from + (v.hatch.to - v.hatch.from) * smoothstep(k.hatch, k.lift, clock);
			return { eye: add(h, ux * d, v.hatch.up, uz * d), target: h };
		}
		case 'lift': {
			const b = v.lift.back;
			return {
				eye: add(h, -ux * b, v.lift.up, -uz * b),
				target: { x: h.x, y: Math.max(h.y + 2, soles + v.lift.look), z: h.z }
			};
		}
		case 'fire': {
			const b = v.fire.back * -toward;
			return {
				eye: add(h, ux * b, v.fire.up, uz * b),
				target: { x: h.x, y: Math.max(h.y + 2, soles + v.fire.look), z: h.z }
			};
		}
		case 'cross': {
			const aim = centre(s, beacon);
			const mid = { x: (h.x + aim.x) / 2, y: h.y, z: (h.z + aim.z) / 2 };
			const span = Math.hypot(aim.x - h.x, aim.z - h.z) || 1;
			const nx = -(aim.z - h.z) / span,
				nz = (aim.x - h.x) / span;
			const off = Math.min(v.cross.offMax, Math.max(v.cross.offMin, span * v.cross.off));
			// Whichever side keeps the eye further inside the hold.
			const inside = (x: number, z: number) =>
				Math.min(x - hall.x0, hall.x1 - x, z - hall.z0, hall.z1 - z);
			const sgn =
				inside(mid.x + nx * off, mid.z + nz * off) >= inside(mid.x - nx * off, mid.z - nz * off)
					? 1
					: -1;
			const p = v.cross.pad;
			const eye = {
				x: Math.min(hall.x1 - p, Math.max(hall.x0 + p, mid.x + sgn * nx * off)),
				y: Math.min(hall.ceiling - p, h.y + v.cross.up),
				z: Math.min(hall.z1 - p, Math.max(hall.z0 + p, mid.z + sgn * nz * off))
			};
			return { eye, target: add(mid, 0, v.cross.look, 0) };
		}
		case 'impact': {
			const aim = centre(s, beacon);
			return { eye: cut.stand ?? impactEye(s, aim, v), target: impactTarget(aim) };
		}
		case 'down': {
			const a = v.down.ahead * toward;
			return {
				eye: add(h, ux * a, v.down.up, uz * a),
				target: { x: h.x, y: Math.max(h.y + 2, soles + v.down.look), z: h.z }
			};
		}
	}
}

/** What shot 5 looks at: a little over the street where the rounds come down. */
const impactTarget = (aim: Vec3): Vec3 => add(aim, 0, 4, 0);

/** Shot 5's stand by `CUT_VIEW` alone, swung `turn` (radians) round `aim`, at `reach` of its distance, `up` m over it. */
function impactEye(s: Strike, aim: Vec3, v: CutViewTuning, turn = 0, reach = 1, up?: number): Vec3 {
	const span = Math.hypot(aim.x - s.post.x, aim.z - s.post.z) || 1;
	const dx = (aim.x - s.post.x) / span,
		dz = (aim.z - s.post.z) / span;
	const { back, side } = v.impact;
	const x = (-dx * back - dz * side) * reach,
		z = (-dz * back + dx * side) * reach;
	const c = Math.cos(turn),
		n = Math.sin(turn);
	return { x: aim.x + x * c + z * n, y: aim.y + (up ?? v.impact.up), z: aim.z + z * c - x * n };
}

/**
 * Shot 5's stand for a fired volley (#3076): the one `CUT_VIEW` gives, unless
 * a building hides the shells landing. Then the first of the others that sees
 * the target and `enough` of the landings: swung round the target, least turn
 * first, then higher, then closer in. None does: the one that sees the most.
 * `sees` says whether nothing stands between an eye and a point, `buried`
 * whether a point is inside a building, where no eye sees it: with a foe on a
 * roof the target and some of the landings are, and no stand is tried for them
 * (#3084). Worked out once, as the volley leaves, so the eye never jumps in the shot.
 */
export function impactStand(
	s: Strike,
	beacon: Vec3,
	sees: (eye: Vec3, at: Vec3) => boolean,
	buried: (at: Vec3) => boolean,
	v: CutViewTuning = CUT_VIEW
): Vec3 {
	const aim = centre(s, beacon);
	const target = impactTarget(aim);
	const { enough, turns, ups, reaches } = v.stand;
	const eyes: Vec3[] = [];
	for (const reach of reaches)
		for (const up of ups)
			for (let k = 0; k < turns; k++) {
				// 0, then a step either way, then two...
				const turn = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((Math.PI * 2) / turns);
				eyes.push(impactEye(s, aim, v, turn, reach, up));
			}
	const landings = s.rounds.map((r) => impactTarget(r.to)).filter((p) => !buried(p));
	// Good enough: that share of them all, or every one that can be seen.
	const goal = Math.min(Math.ceil(enough * s.rounds.length), landings.length);
	let best = eyes[0]!;
	let most = -1;
	// Those that see the target; with none (it is under a roof the shells land on), any.
	for (const any of buried(target) ? [true] : [false, true]) {
		for (const eye of eyes) {
			if (!any && !sees(eye, target)) continue;
			let seen = 0;
			for (let i = 0; i < landings.length; i++) {
				// Too few left to beat the best so far.
				if (seen + landings.length - i <= most) break;
				if (sees(eye, landings[i]!)) seen++;
			}
			if (seen >= goal) return eye;
			if (seen > most) {
				most = seen;
				best = eye;
			}
		}
		if (most > 0) break;
	}
	return best;
}

/** Where the rounds come down: the middle of where they land, or (none yet) its aim, else the beacon. */
function centre(s: Strike, beacon: Vec3): Vec3 {
	const or = s.aim ?? beacon;
	if (!s.rounds.length) return { x: or.x, y: s.post.y, z: or.z };
	let x = 0,
		z = 0;
	for (const r of s.rounds) {
		x += r.to.x;
		z += r.to.z;
	}
	return { x: x / s.rounds.length, y: s.post.y, z: z / s.rounds.length };
}
