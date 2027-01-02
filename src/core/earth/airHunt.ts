/**
 * The Invid up in the air after an Alpha Fighter (#4364). David, asked whether they should
 * come up and fight you there: "Yes, for sure."
 *
 * On the ground a Scout stays as slow as David made it (#3417) and flies as little
 * (./scoutFly). This is their other flight, the show's, and they have it only while there
 * is a jet up (./airborne): with none, nothing here is asked anything (`huntOf`).
 *
 * By Decision 0021 it is wings, senses and a reason, and no rule for when to do what:
 *
 * - **What they can do.** A Scout goes fast and turns wide, and claws what it gets to. A
 *   Shock Trooper is slower, and its discs go faster up here (./invidDiscs `FAST`). Every
 *   jet at full throttle leaves all of them behind.
 * - **What they sense.** Their eyes, which see a jet in the open sky from far off and not
 *   through a house or a hill. And its engine, from anywhere (Canon.md), but only as a
 *   feeling now and then of where it was (`AIR.feelsMs`): in between, one that does not see
 *   it knows no more than where it last did.
 * - **What they know.** That, and which way it was going as they saw it. They reckon from it
 *   where it will be, so they meet one that flies straight and miss one that does not.
 * - **What they care about.** A Scout, getting to it. A Shock Trooper, a clear shot from
 *   well off it. Once it is down they come down where they last had it, and from there on
 *   their own minds have them (./scout, ./trooper), who look for it.
 *
 * With somebody else on the ground (`huntOf`), one in three stays down for them.
 *
 * Soldiers and Enforcers never go up: ./soldier points at it, and ./enforcer's beam reaches
 * after it, slowly. A Royal Command Battloid flies as it is (./royal).
 *
 * All of it is on each one's own record (`Scout.wing`). Engine-free, on the fixed tick,
 * nothing random. Taste call (taste:pacing): every number is Scout's pick or a guess, not
 * yet seen by David.
 */
import { isSmoking } from '../combat/damage';
import { ALERT, stepAlert, type AlertTuning } from '../guide/alert';
import { INVID_SCOUT, INVID_TROOPER } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import type { PlayerId } from '../players/id';
import { applyHit, type Hit, type Run, type RunRules, type RunStep } from '../run';
import { airborne } from './airborne';
import { ahead, AIR, skyward, type Course, type Flies } from './airTuning';
import { BLEED } from './bleed';
import type { Pulse } from './feel';
import { holdsFire, type Shelter } from './flowers';
import { FAST, stepDiscGun } from './invidDiscs';
import type { Spot } from './openGround';
import { flyStep } from './royalFly';
import {
	bleeding,
	floorUnder,
	landsBy,
	SCOUT,
	scoutEdgeClaw,
	scoutEdgeSpeed,
	scoutUp,
	unKnocked,
	type Scout,
	type ScoutMind,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';
import { roomAt, skyOf, skyOpen, type Landing, type Sky, type Taken } from './scoutFly';
import { SKYFALL } from './skyfall';
import { barrelsAt, TROOPER } from './trooper';
import { letGo } from './trooperGrab';
import { trooperSky } from './trooperGround';

/** One of them on the wing: its own, on its record (`Scout.wing`). */
export interface Wing {
	/** About to leave the ground; its ball swelling; up; or on its way down. */
	readonly phase: 'waits' | 'swell' | 'hunt' | 'down';
	/** Ms into it. */
	readonly ms: number;
	/** m/s. */
	readonly v: Vec3;
	/** How the jet was going as it last saw it. Absent: it never has, twice running. */
	readonly goes?: Course;
	/** Ms until it next feels the engine. */
	readonly feelsMs: number;
	/** A Scout: swinging out after a pass, ms left. A Shock Trooper: till its guns can go again. */
	readonly restMs: number;
	/** Where it comes down. */
	readonly to?: Landing;
}

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const plan = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };

const eyesIn = (senses: typeof INVID_SCOUT): AlertTuning => {
	const { cone, near, lookMs, lostMs } = AIR.eyes;
	// What one feels of an engine is put to it as a sound, and some of them hear nothing.
	return skyward({ ...ALERT, ...senses, ear: 1, cone, near, lookMs, lostMs });
};
const EYES = { scout: eyesIn(INVID_SCOUT), shockTrooper: eyesIn(INVID_TROOPER) } as const;

/** How it goes, off two looks a step apart; nothing where that is no way anything goes. */
function going(
	was: Course | undefined,
	before: Vec3 | null,
	now: Vec3,
	dt: number
): Course | undefined {
	if (!before) return was;
	const off = (k: 'x' | 'y' | 'z') => (now[k] - before[k]) / dt;
	const v = { x: off('x'), y: off('y'), z: off('z') };
	if (Math.hypot(v.x, v.y, v.z) > 500) return undefined;
	if (!was) return { v };
	const old = was.v;
	const bends = was.bends ?? ZERO;
	// Slower to make out how it turns than where it goes: one that jinks is round the other way by then.
	const turn = (k: 'x' | 'y' | 'z') => bends[k] + ((v[k] - old[k]) / dt - bends[k]) * 0.05;
	return { v, bends: { x: turn('x'), y: turn('y'), z: turn('z') } };
}

/** `s` with its feet under it again: nothing of this on its record. */
export function unwinged(s: Scout): Scout {
	if (!s.wing) return s;
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.wing;
	return out;
}

/** `mind` with nothing it was at on the ground: it looks afresh once it is down. */
function cleared(mind: ScoutMind, dtMs: number): ScoutMind {
	const out: { -readonly [K in keyof ScoutMind]: ScoutMind[K] } = {
		...mind,
		ms: mind.ms + dtMs,
		looked: [],
		place: null,
		dwellMs: 0,
		way: [],
		thinkMs: 0
	};
	for (const k of ['search', 'stuck', 'shut', 'aside', 'tends', 'felt', 'peek'] as const)
		delete out[k];
	return out;
}

/** `s` with nothing of its ordinary flight, its roof or its discs on it. */
function bare(s: Scout): Scout {
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...unKnocked(s) };
	for (const k of ['flight', 'roof', 'flyMs', 'discs'] as const) delete out[k];
	return out;
}

/** What one has to go on up there. */
export interface AirSenses {
	/** Whom it may see; null: nobody (it may be on the ground again). */
	readonly quarry: ScoutQuarry | null;
	/** Where the jet it is after is, its engine running up in the air; null: it is not up. */
	readonly engine: Vec3 | null;
	/** The protoculture at work, for one on its way down. */
	readonly pulses: readonly Pulse[];
	readonly others: readonly Scout[];
	readonly fallen?: (building: number) => boolean;
	/** Its own plants that it will not fire through (#3586). Absent: none. */
	readonly shelter?: Shelter;
}

/** What it makes of the jet, a step on. */
function looked(was: Scout, wing: Wing, w: ScoutWorld, senses: AirSenses, dtMs: number) {
	const { quarry, engine, pulses } = senses;
	const fly = flies(was);
	const eye = { ...was.position, y: was.position.y + fly.middle };
	let feelsMs = Math.max(0, wing.feelsMs - dtMs);
	const noise: { readonly at: Vec3; readonly reach: number }[] = [];
	// What is on the ground it feels from as far as it ever did.
	if (!engine) noise.push(...pulses.filter((p) => p.runs && !p.loose));
	else if (!was.alert.sees && feelsMs <= 0 && gap(engine, eye) < AIR.felt) {
		noise.push({ at: engine, reach: AIR.felt });
		feelsMs = AIR.feelsMs;
	}
	const seen = stepAlert(
		was.alert,
		w.sight,
		eye,
		upright(was.heading),
		{ ...(quarry ?? NOBODY), ...(noise.length ? { noise } : {}) },
		dtMs,
		EYES[was.trooper ? 'shockTrooper' : 'scout']
	);
	const { alert } = seen;
	const has = alert.state === 'spotted' && alert.sees && !!quarry;
	if (has) feelsMs = AIR.feelsMs;
	const goes = has
		? going(
				wing.goes,
				was.alert.sees && was.alert.state === 'spotted' ? was.alert.at : null,
				quarry.position,
				dtMs / 1000
			)
		: undefined;
	return {
		alert,
		feelsMs,
		goes,
		target: has ? quarry : null,
		raised: seen.raised ? { raised: seen.raised } : {}
	};
}

/** How `s` flies here: a badly hurt one limps (#3236), and a later wave's are quicker (#3411). */
function flies(s: Scout): Flies {
	const t = s.trooper ? AIR.trooper : AIR.scout;
	const edge = s.trooper ? 1 : scoutEdgeSpeed(s.edge ?? 0).chase / SCOUT.speed.chase;
	const limp = s.bleed && isSmoking(s.health) ? BLEED.limp : 1;
	return edge * limp === 1 ? t : { ...t, speed: t.speed * edge * limp };
}

const skyFor = (s: Scout, w: ScoutWorld, fallen?: (building: number) => boolean): Sky =>
	s.trooper ? trooperSky(w, fallen) : skyOf(w.layout, w.world, fallen);

/** Out of the way of the rest up here, no faster than `AIR.apart.give`, and into nothing. */
function spaced(sky: Sky, me: Scout, at: Vec3, others: readonly Scout[], dt: number): Vec3 {
	const { least, give } = AIR.apart;
	const by = { x: 0, y: 0, z: 0 };
	for (const o of others) {
		if (!o.flight || o.flight.phase !== 'air') continue;
		const far = gap(at, o.position);
		if (far >= least) continue;
		// On one spot, each goes its own way.
		const a = me.id * 2.4;
		const [x, y, z] =
			far > 1e-6
				? [(at.x - o.position.x) / far, (at.y - o.position.y) / far, (at.z - o.position.z) / far]
				: [Math.sin(a), 0, Math.cos(a)];
		by.x += x * (least - far);
		by.y += y * (least - far);
		by.z += z * (least - far);
	}
	const long = Math.hypot(by.x, by.y, by.z);
	if (long < 1e-6) return at;
	const k = Math.min(1, (give * dt) / long);
	const to = { x: at.x + by.x * k, y: at.y + by.y * k, z: at.z + by.z * k };
	return sky.over(at, to) > to.y ? at : to;
}

/** Which way each has for its own round the jet (radians), and how far over or under it (-1 to 1). */
const sideOf = (s: Scout) => ({ a: s.id * 2.4, up: ((s.id * 7) % 5) / 2 - 1 });

/** `to` and on past it from `here`, so it is not slowed down for. */
function through(here: Spot, to: Spot, by: number): Spot {
	const far = plan(here, to);
	if (far < 1e-6) return to;
	return { x: to.x + ((to.x - here.x) / far) * by, z: to.z + ((to.z - here.z) / far) * by };
}

/** One in the air, its feet at `position`, a step on toward `goal`. */
function flown(
	was: Scout,
	wing: Wing,
	sky: Sky,
	goal: Spot & { readonly up: number },
	top: number,
	others: readonly Scout[],
	dtMs: number
): { readonly position: Vec3; readonly v: Vec3 } {
	const moved = flyStep(sky, was.position, wing.v, goal, top, flies(was), dtMs);
	return { position: spaced(sky, was, moved.position, others, dtMs / 1000), v: moved.v };
}

/** What every step up there leaves on its record. */
function held(was: Scout, wing: Wing, position: Vec3, heading: number, dtMs: number): Scout {
	return {
		...bare(was),
		position,
		heading,
		before: { position: was.position, heading: was.heading },
		speed: Math.hypot(wing.v.x, wing.v.z),
		claw: null,
		mind: cleared(was.mind, dtMs),
		flight: {
			phase: 'air',
			ms: (was.flight?.ms ?? 0) + dtMs,
			to: { x: position.x, z: position.z },
			vy: wing.v.y,
			legs: Math.min(1, (was.flight?.legs ?? 0) + dtMs / 1200)
		},
		wing,
		...(was.trooper
			? {
					trooper: {
						...letGo(was.trooper),
						sunk: 0,
						sunkBefore: 0,
						ridge: false,
						health: was.health.left
					}
				}
			: {})
	};
}

/** ...told as the rest of them are, what it bleeds falling to what is under it. */
const done = (
	was: Scout,
	now: Scout,
	w: ScoutWorld,
	{ fallen }: AirSenses,
	dtMs: number,
	more: Partial<ScoutStep> = {}
): ScoutStep => ({
	...bleeding(was, now, w, dtMs, {
		...now.position,
		y: w.bleeds ? floorUnder(w, now.position, fallen) : now.position.y
	}),
	...more
});

/** Its ball swelling on the ground, its feet about to leave it. */
function swells(was: Scout, wing: Wing, w: ScoutWorld, senses: AirSenses, dtMs: number): ScoutStep {
	const see = looked(was, wing, w, senses, dtMs);
	const { alert, feelsMs } = see;
	const ms = wing.ms + dtMs;
	const goes = ms >= AIR.swellMs;
	const { position: here } = was;
	const most = (flies(was).turn * dtMs) / 1000;
	const to = alert.at && plan(alert.at, here) > 1 ? alert.at : null;
	const off = to ? wrap(Math.atan2(to.x - here.x, to.z - here.z) - was.heading) : 0;
	const now = held(
		was,
		{ ...wing, phase: goes ? 'hunt' : 'swell', ms: goes ? 0 : ms, v: ZERO, feelsMs },
		here,
		wrap(was.heading + clamp(off, -most, most)),
		dtMs
	);
	const flight = goes
		? { ...now.flight!, ms: 0, legs: 0 }
		: { phase: 'swell' as const, ms, to: { x: here.x, z: here.z }, vy: 0, legs: 0 };
	return done(was, { ...now, alert, flight }, w, senses, dtMs, see.raised);
}

/** Up, and after it. */
function hunts(was: Scout, wing: Wing, w: ScoutWorld, senses: AirSenses, dtMs: number): ScoutStep {
	const { others, fallen } = senses;
	const sky = skyFor(was, w, fallen);
	const see = looked(was, wing, w, senses, dtMs);
	const { alert, target, goes } = see;
	const fly = flies(was);
	const { position: here } = was;
	const middle = { ...here, y: here.y + fly.middle };
	const { a, up } = sideOf(was);
	const known = alert.at ?? here;
	const next: Wing = {
		phase: 'hunt',
		ms: wing.ms + dtMs,
		v: wing.v,
		feelsMs: see.feelsMs,
		restMs: Math.max(0, wing.restMs - dtMs),
		...(goes ? { goes } : {})
	};

	// Where it goes.
	let goal: Spot & { readonly up: number };
	const off = gap(middle, known);
	if (!target) {
		// To where it last had it, and round that.
		const { wide, turn } = AIR.rounds;
		const round = a + (turn * next.ms) / 1000;
		const far = plan(here, known) > wide * 2;
		goal = {
			x: known.x + (far ? 0 : Math.sin(round) * wide),
			z: known.z + (far ? 0 : Math.cos(round) * wide),
			up: known.y + up * 10
		};
	} else if (was.trooper) {
		// Off to the side it is on already, about as high.
		const at = ahead(middle, known, goes, fly.speed);
		const from = plan(here, at) > 1 ? Math.atan2(here.x - at.x, here.z - at.z) : a;
		const { off: keeps } = AIR.gun;
		goal = {
			x: at.x + Math.sin(from + 0.25 * up) * keeps,
			z: at.z + Math.cos(from + 0.25 * up) * keeps,
			up: at.y + up * 24
		};
	} else {
		const at = ahead(middle, known, goes, fly.speed);
		const wide = next.restMs > 0 ? AIR.claw.wide : Math.min(AIR.cloud.most, off * AIR.cloud.share);
		const by = {
			x: at.x + Math.sin(a) * wide,
			z: at.z + Math.cos(a) * wide
		};
		goal = { ...through(here, by, 90), up: at.y - fly.middle + (up * wide) / 2 };
	}
	const { position, v } = flown(was, wing, sky, goal, fly.speed, others, dtMs);

	// How it faces: at what it means to shoot, or the way it goes.
	const pace = Math.hypot(v.x, v.z);
	const aims = was.trooper && target ? ahead(middle, known, goes, FAST.speed) : null;
	const facing = aims
		? Math.atan2(aims.x - here.x, aims.z - here.z)
		: pace > 4
			? Math.atan2(v.x, v.z)
			: plan(known, here) > 1
				? Math.atan2(known.x - here.x, known.z - here.z)
				: was.heading;
	const most = (fly.turn * dtMs) / 1000;
	const heading = wrap(was.heading + clamp(wrap(facing - was.heading), -most, most));
	const now: Scout = { ...held(was, { ...next, v }, position, heading, dtMs), alert };
	const out = was.trooper
		? shoots(was, now, target ? known : null, goes, senses, dtMs)
		: claws(was, now, target, goes, dtMs);
	return done(was, out.scout, w, senses, dtMs, { ...see.raised, ...out.more });
}

interface Did {
	readonly scout: Scout;
	readonly more: Partial<ScoutStep>;
}

/** A Scout's claw up there: up before it gets to it, and down on it as it does. */
function claws(
	was: Scout,
	now: Scout,
	target: ScoutQuarry | null,
	goes: Course | undefined,
	dtMs: number
): Did {
	const t = AIR.claw;
	const wing = now.wing!;
	const { raiseMs, restMs } = scoutEdgeClaw(was.edge ?? 0);
	const claw = was.claw && { ...was.claw, ms: was.claw.ms + dtMs };
	const next = (claw: Scout['claw'], wings = wing.restMs, more: Partial<ScoutStep> = {}): Did => ({
		scout: { ...now, claw, wing: { ...wing, restMs: wings } },
		more
	});
	if (claw?.phase === 'swipe')
		return next(claw.ms < SCOUT.claw.swipeMs ? claw : { phase: 'rest', ms: 0 });
	if (claw?.phase === 'rest') return next(claw.ms < restMs ? claw : null);
	const middle = { ...now.position, y: now.position.y + AIR.scout.middle };
	const off = target ? gap(middle, target.position) : Infinity;
	if (claw) {
		if (target && off <= t.reach && claw.ms >= raiseMs)
			return next({ phase: 'swipe', ms: 0 }, t.passMs, { struck: true });
		return claw.ms > t.holdMs ? next({ phase: 'rest', ms: 0 }, t.passMs / 2) : next(claw);
	}
	if (!target || wing.restMs > 0) return next(null);
	// How soon it would be there, as the two of them go now.
	const way = {
		x: target.position.x - middle.x,
		y: target.position.y - middle.y,
		z: target.position.z - middle.z
	};
	const rel = {
		x: wing.v.x - (goes?.v.x ?? 0),
		y: wing.v.y - (goes?.v.y ?? 0),
		z: wing.v.z - (goes?.v.z ?? 0)
	};
	const closes = off > 1e-6 ? (way.x * rel.x + way.y * rel.y + way.z * rel.z) / off : 0;
	const soon = (off - t.reach) / Math.max(closes, 1) < t.earlyMs / 1000;
	return next(soon ? { phase: 'raise', ms: 0 } : null);
}

/** A Shock Trooper's guns up there: the ball, then pairs at where the jet will be as each goes. */
function shoots(
	was: Scout,
	now: Scout,
	known: Vec3 | null,
	goes: Course | undefined,
	{ shelter }: AirSenses,
	dtMs: number
): Did {
	const t = AIR.gun;
	const wing = now.wing!;
	const own = was.trooper!;
	const barrels = barrelsAt(now);
	const mouth = {
		x: (barrels[0]!.x + barrels[1]!.x) / 2,
		y: barrels[0]!.y,
		z: (barrels[0]!.z + barrels[1]!.z) / 2
	};
	const at = known && ahead(mouth, known, goes, FAST.speed);
	const firing = own.gun.heldMs !== null;
	// Low enough for a plant to stand between, it is as on the ground (#3586).
	const barred = !!at && at.y < 8 && holdsFire(shelter, [now.position], [at]);
	const faced =
		!!at &&
		Math.abs(wrap(Math.atan2(at.x - mouth.x, at.z - mouth.z) - now.heading)) < t.arc &&
		gap(mouth, at) < t.reach;
	const pull = !firing && !barred && faced && wing.restMs <= 0;
	// Out of its sight the ball goes out.
	const { gun, pairs } = stepDiscGun(own.gun, { pull, up: !!at && !barred }, dtMs);
	const bursts = own.bursts + (pull ? 1 : 0);
	const ends = firing && gun.heldMs === null;
	const restMs = ends ? (own.gun.gone || pairs ? t.restMs : t.offMs) : wing.restMs;
	return {
		scout: {
			...now,
			wing: { ...wing, restMs },
			trooper: { ...now.trooper!, gun, bursts, target: at ?? own.target }
		},
		more:
			pairs && at
				? { fires: { shot: `${was.id}.${bursts}.a${now.mind.ms}`, barrels, at, fast: true } }
				: {}
	};
}

/** Down again: over to where it last had it, and the last of the way as it always lands. */
function comesDown(
	was: Scout,
	wing: Wing,
	w: ScoutWorld,
	senses: AirSenses,
	dtMs: number
): ScoutStep {
	const { others, fallen, quarry } = senses;
	const sky = skyFor(was, w, fallen);
	const see = looked(was, wing, w, senses, dtMs);
	const { alert } = see;
	const { position: here } = was;
	const t = AIR.down;
	const { a } = sideOf(was);
	const known = alert.at ?? here;
	// No further out than a wave comes down: past that there is nothing but the storm.
	const far = Math.hypot(known.x, known.z);
	const k = far > SKYFALL.out ? SKYFALL.out / far : 1;
	const ring = t.ring * (1 + (was.id % 3));
	const want = { x: known.x * k + Math.sin(a) * ring, z: known.z * k + Math.cos(a) * ring };
	let { to } = wing;
	if (!to || plan(to, want) > 25) {
		const taken: Taken[] = others.flatMap((o) =>
			o.wing?.to
				? [{ ...o.wing.to, y: sky.ground.height(o.wing.to.x, o.wing.to.z), by: 6 }]
				: landsBy(sky, was, o, 0.6)
		);
		if (quarry) taken.push({ ...quarry.position, by: t.room });
		const spot = sky.ground.free(want);
		to = roomAt(sky, spot, taken) ?? spot;
	}
	const floor = sky.ground.height(to.x, to.z);
	const over = Math.max(floor, sky.over(to, to)) + t.from;
	// Each has a spot of its own: over it, none gives way, or they would hold each other off the ground.
	const near = plan(here, to) < 2 * AIR.apart.least;
	const { position, v } = flown(
		was,
		wing,
		sky,
		{ ...to, up: over },
		t.speed,
		near ? [] : others,
		dtMs
	);
	const pace = Math.hypot(v.x, v.z);
	const face = pace > 4 ? Math.atan2(v.x, v.z) : was.heading;
	const most = (flies(was).turn * dtMs) / 1000;
	const heading = wrap(was.heading + clamp(wrap(face - was.heading), -most, most));
	const next: Wing = { ...wing, phase: 'down', ms: wing.ms + dtMs, v, feelsMs: 0, restMs: 0, to };
	delete (next as { goes?: Course }).goes;
	const now: Scout = { ...held(was, next, position, heading, dtMs), alert };
	const there = plan(position, to) < 1.5 && position.y - over < 2 && pace < 6;
	if (!there) return done(was, now, w, senses, dtMs, see.raised);
	// The rest is its own: it knows where that was on the ground.
	const at = alert.at && !quarry?.flying ? grounded(sky, alert.at) : alert.at;
	const lands: Scout = {
		...unwinged(now),
		alert: { ...alert, at },
		flight: { ...now.flight!, ms: 0, to, vy: Math.max(v.y, -4) }
	};
	return done(was, lands, w, senses, dtMs, see.raised);
}

/** `at`, up in the air, put on the ground under it: where something was seen up there is where to look for it. */
function grounded(sky: Sky, at: Vec3): Vec3 {
	const floor = sky.ground.height(at.x, at.z);
	return at.y > floor + 12 ? { ...at, y: floor } : at;
}

/** Ms each waits from when it first feels the jet go up. */
const waitOf = ({ id }: Scout) => (id % AIR.rises.row) * AIR.rises.eachMs;

/** Whether it could leave the ground from here, as it stands. */
function ready(s: Scout, w: ScoutWorld, fallen?: (building: number) => boolean): boolean {
	if (s.knocked || s.flight?.phase === 'swell') return false;
	if (s.trooper && (s.trooper.phase !== 'up' || s.trooper.grab)) return false;
	if (s.claw && s.claw.phase !== 'rest') return false;
	return s.flight?.phase === 'air' || skyOpen(skyFor(s, w, fallen), s.position, s.roof);
}

/**
 * One fixed step of `was`, a Scout or a Shock Trooper, with a jet up or only just down.
 * `usual` is its own mind's step (./scout, ./trooper), which has it while its feet are on
 * the ground.
 */
export function stepAir(
	was: Scout,
	w: ScoutWorld,
	dtMs: number,
	senses: AirSenses,
	usual: (s: Scout) => ScoutStep
): ScoutStep {
	const { engine, fallen } = senses;
	if (!scoutUp(was)) return usual(unwinged(was));
	const { wing } = was;
	if (!wing || wing.phase === 'waits') {
		if (!engine) return usual(unwinged(was));
		const ms = wing ? wing.ms + dtMs : 0;
		const waits: Wing = { phase: 'waits', ms, v: ZERO, feelsMs: 0, restMs: 0 };
		// Digging in, its eye still out, it thinks better of it: under there it would feel nothing of this.
		const { trooper } = was;
		if (trooper?.phase === 'dig' && trooper.sunk < TROOPER.eye)
			return usual({ ...was, wing: waits, trooper: { ...trooper, phase: 'climb', ms: 0 } });
		if (ms < waitOf(was) || !ready(was, w, fallen)) return usual({ ...was, wing: waits });
		// In the air already, on its own slow way somewhere, it goes on from there.
		if (was.flight?.phase === 'air') {
			const { speed, heading } = was;
			const v = { x: Math.sin(heading) * speed, y: was.flight.vy, z: Math.cos(heading) * speed };
			return hunts(was, { ...waits, phase: 'hunt', ms: 0, v }, w, senses, dtMs);
		}
		return swells(was, { ...waits, phase: 'swell', ms: 0 }, w, senses, dtMs);
	}
	if (wing.phase === 'swell') {
		// It is down again before they were up.
		if (!engine) return usual(unflown(unwinged(was)));
		return swells(was, wing, w, senses, dtMs);
	}
	if (!engine) return comesDown(was, wing, w, senses, dtMs);
	const back: Wing = { ...wing, phase: 'hunt' };
	delete (back as { to?: Landing }).to;
	return hunts(was, wing.to ? back : wing, w, senses, dtMs);
}
function unflown(s: Scout): Scout {
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.flight;
	return out;
}

// ---- In the run ----

/** Somebody they may go for. */
export interface AirTarget extends ScoutQuarry {
	/** Whose body it is, where it is not the player's whose step this is. */
	readonly id?: PlayerId;
}
/** What one of them did to another player than the one whose step moves the world: theirs to take (`reached`). */
export interface InvidBlow {
	readonly to: PlayerId;
	readonly hit: Hit;
}

/** Who each of them is after in this step. */
export interface Hunt {
	/** The player whose step this is. */
	readonly mine: AirTarget;
	readonly of: (s: Scout) => AirTarget;
	/** Everybody else there is to be hit, besides the player whose step this is. */
	readonly others: readonly AirTarget[];
	/** What `s` feels of the protoculture at work: of a jet that is not its business, nothing. */
	readonly feels: (s: Scout, pulses: readonly Pulse[]) => readonly Pulse[];
	readonly step: typeof stepOne;
}

const isJet = (p: Pulse) => p.reach >= AIR.felt;

/**
 * Who each of the Invid is after while there is a jet up, `quarry` being the player whose
 * step this is; null where none is and none of them is still on its way down. One in
 * `AIR.stays` of those with wings keeps to somebody on the ground, if anybody is.
 */
function huntOf(run: Run, quarry: ScoutQuarry): Hunt | null {
	const mine: AirTarget = airborne(run.alphaFlight) ? { ...quarry, flying: true } : quarry;
	const others = (run.others?.around ?? [])
		.filter((a) => !a.safe)
		.map(({ id, flies, armoured, quarry: { position, afoot } }): AirTarget => ({
			...{ id, position, afoot },
			...(flies ? { flying: true as const } : {}),
			...(armoured ? { armoured } : {})
		}));
	// There is only the one jet.
	const jet = [mine, ...others].find((p) => p.flying);
	if (!jet) {
		const still = run.scouts?.some((s) => s.wing || s.royal?.soars);
		if (!still) return null;
		return { mine, of: () => mine, others: [], feels: (_, pulses) => pulses, step: stepOne };
	}
	const down = [mine, ...others].filter((p) => !p.flying);
	const nearest = (s: Scout, all: readonly AirTarget[]) =>
		all.reduce((a, b) => (gap(b.position, s.position) < gap(a.position, s.position) ? b : a));
	const of = (s: Scout): AirTarget => {
		// The hive's own (#4365) and hangar thieves (#4369) are not for this.
		if (s.hive || s.thief) return mine.flying ? quarry : mine;
		if (!down.length) return jet;
		if (s.royal) return jet;
		if (s.kind === 'soldier' || s.kind === 'enforcer') return nearest(s, [jet, ...down]);
		return s.id % AIR.stays === 0 ? nearest(s, down) : jet;
	};
	const engine: Pulse = { at: jet.position, reach: AIR.felt, runs: true };
	return {
		...{ mine, of, others, step: stepOne },
		feels: (s, pulses) => {
			if (s.hive || s.thief) return pulses;
			const rest = pulses.filter((p) => !isJet(p));
			if (!of(s).flying) return rest;
			// One that flies by itself feels it now and then, as the rest up there do.
			const due =
				!s.royal?.soars ||
				Math.floor(s.mind.ms / AIR.feelsMs) > Math.floor((s.mind.ms - STEP_MS) / AIR.feelsMs);
			return due ? [...rest, engine] : rest;
		}
	};
}

/** `s`, a step on by its wings, if it has any business up there, its own mind's step being `usual`; null: it has none. */
function stepOne(
	s: Scout,
	{
		quarry,
		seen,
		pulses,
		others,
		fallen,
		shelter
	}: {
		readonly quarry: ScoutQuarry;
		/** ...as far as its eyes may find them. */
		readonly seen: ScoutQuarry | null;
		readonly pulses: readonly Pulse[];
		readonly others: readonly Scout[];
		readonly fallen: ((building: number) => boolean) | undefined;
		readonly shelter: Shelter | undefined;
	},
	w: ScoutWorld,
	usual: (s: Scout) => ScoutStep
): ScoutStep | null {
	if (s.hive || s.thief || s.flight?.sky || (s.kind && !s.trooper)) return null;
	const engine = quarry.flying ? quarry.position : null;
	if (!engine && !s.wing) return null;
	const senses: AirSenses = {
		...{ quarry: seen, engine, pulses, others },
		...(fallen ? { fallen } : {}),
		...(shelter ? { shelter } : {})
	};
	return stepAir(s, w, STEP_MS, senses, usual);
}

/** `step` of a player others' step hurt: what the Invid did to them (`blows`) in it, and told so. */
function reached(step: RunStep, blows: readonly InvidBlow[], rules: RunRules): RunStep {
	const was = step.run;
	const run = blows.reduce(
		(r, { to, hit }) => (to === r.you && !r.death.mia ? applyHit(r, hit, rules).run : r),
		was
	);
	if (run === was) return step;
	const mia = !!run.death.mia && !was.death.mia;
	const hurt = !run.death.mia && (run.pilotHurt?.damage ?? 0) > (was.pilotHurt?.damage ?? 0);
	return {
		...step,
		run,
		...(was.drive && !run.drive && !mia
			? { drive: { ...step.drive, out: true as const, thrown: true as const, bike: true as const } }
			: {}),
		...(mia || hurt
			? {
					death: {
						hull: !!step.death?.hull,
						mia: mia || !!step.death?.mia,
						...(hurt ? { pilot: true as const } : {})
					}
				}
			: {}),
		...(mia && run.noMachine && !was.drive ? { pilotDown: { blast: false } } : {})
	};
}

/** What `RunRules.alphaHangar` brings with it for them. */
export const AIR_CODE = { huntOf, reached } as const;
