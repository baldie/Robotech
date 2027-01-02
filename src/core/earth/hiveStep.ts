/**
 * The hive's part of `stepRun` (#4365; the place is ./hive): its guards, the alarm, and
 * the waves that leave by its crown.
 *
 * - **The guards** are Invid like any other (./scout, ./trooper), with the same eyes and
 *   the same minds. What is theirs is where they go: their rounds are the crater's
 *   (`guardWorld`), they know nothing of an engine further off, and they give up on
 *   somebody who gets far enough away from it. They are `guest`s: no wave's, and worth nothing.
 * - **The alarm** is set off by an engine or a shot near by, or by an Invid seeing somebody
 *   there. Its guards are told where that was (Decision 0021): one more pulse (./feel), and
 *   never where whoever did it has gone since. It settles once nobody has been near for a while.
 * - **The raid** (#4366). Fifteen canisters lie in its chamber, like any dropped one: what flies
 *   to whom, and how much they carry, is ./pickupStep's. Taking one sets off the alarm. It fills
 *   up when a wave is beaten, never with time. With somebody inside, more guards set out, one
 *   after another, from round the back: they come in by the way the thief has to leave by.
 * - **Its flowers** hide whoever is in them while it is calm, so well that no Invid sees them
 *   at all; the town's own only stop an attack (./flowers). Alarmed, they hide nobody.
 *
 * Engine-free, on the fixed tick, nothing random. Every number is a guess (taste:pacing).
 */
import { drop } from '../hand/hand';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import type { Pulse } from './feel';
import { PATCH, type Patch } from './flowers';
import { cansOf, fromHive, HIVE, inHive, type Hive, type HiveRun } from './hive';
import { hiveCanAt } from './hangarRaid';
import { hatches, podsAround, podsStruck, podsWake } from './hivePodStep';
import type { Spot } from './openGround';
import { openGroundOf } from './openGround';
import { scoutAt, scoutUp, type Place, type Scout, type ScoutStep, type ScoutWorld } from './scout';
import { trooperAt } from './trooper';
import { trooperSoft } from './trooperGround';
import { trooperCount } from './waveCounts';

/** The hive's rules, on Earth with `?alphahives=on` alone. */
export interface HiveRules {
	/** Its own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof HIVE_CODE;
	readonly at: Hive;
	/** The town as its guards know it: their rounds are the crater's. */
	readonly world: ScoutWorld;
}

const TURN = 2 * Math.PI;
const round = (hive: Spot, a: number, r: number): Spot => ({
	x: hive.x + Math.sin(a) * r,
	z: hive.z + Math.cos(a) * r
});

/** How many places there are to a guard's round of the crater's floor. */
const POSTS = 12;
/** ...and how far out the one before each way in is (m). */
const BEFORE = HIVE.reach + 12;
/** ...and in the chamber (#4366): how many, and how far out from its middle (m). */
const INSIDE = { posts: 5, r: 20 };

/** `w`, as one that guards `hive` knows it: every place it has business at is by the crater. */
export function guardWorld(w: ScoutWorld, hive: Hive): ScoutWorld {
	const ground = openGroundOf(w.layout, w.world);
	const stands = (p: Spot) => {
		const free = ground.free(p);
		return Math.hypot(free.x - p.x, free.z - p.z) < 1e-6;
	};
	/** Looking out from the dome. */
	const post = (a: number, r: number): Place => ({
		...round(hive, a, r),
		look: round(hive, a, r + 9)
	});
	const ring = Array.from({ length: POSTS }, (_, k) =>
		post(hive.turn + ((k + 0.5) / POSTS) * TURN, HIVE.round)
	).filter(stands);
	const ways = hive.gaps.map((a) => post(a + 0.09, BEFORE)).filter(stands);
	// In among the canisters, each looking across at the rest.
	const within = Array.from({ length: INSIDE.posts }, (_, k): Place => {
		const a = hive.turn + (k / INSIDE.posts) * TURN;
		return { ...round(hive, a, INSIDE.r), look: round(hive, a, -INSIDE.r) };
	}).filter(stands);
	const near = w.places.hiding.filter((p) => fromHive(hive, p) < HIVE.reach + 40);
	return {
		...w,
		places: {
			rounds: [...ring, ...ways, ...within],
			hiding: [...near, ...ring, ...ways, ...within]
		}
	};
}

/** `run` with its hive calm and its guards about it, for a run that has just begun. */
function begun(run: Run, rules: RunRules): Run {
	const kit = rules.hive;
	if (!kit) return run;
	const calm: Run = run.hive
		? run
		: filled({ ...run, hive: { alarm: null, taken: cansOf(kit.at).map((_, k) => k) } }, kit);
	if (!rules.scouts || run.scouts?.some((s) => s.hive)) return calm;
	const from = Math.max(0, ...(run.scouts ?? []).map((s) => s.id)) + 1;
	const { rounds } = kit.world.places;
	if (!rounds.length) return calm;
	const { scouts, troopers } = HIVE.guards;
	const many = scouts + (rules.scouts.troopers ? troopers : 0);
	const within = rounds.slice(-INSIDE.posts);
	const guards = Array.from({ length: many }, (_, k): Scout => {
		// The last of them in the chamber, on the far side from the big way in; the rest about the crater.
		const far = k - (many - HIVE.guards.inside);
		const p =
			far >= 0
				? within[(2 + far) % within.length]!
				: rounds[Math.floor(((k + 0.5) / many) * Math.min(rounds.length, POSTS))]!;
		return guardAt(kit, p, from + k, k >= scouts);
	});
	return { ...calm, scouts: [...(run.scouts ?? []), ...guards] };
}

/** A guard stood at `p`, looking out: `called`, up and ready to go. */
function guardAt(
	{ world }: HiveRules,
	p: Place,
	id: number,
	trooper: boolean,
	called = false
): Scout {
	const heading = Math.atan2(p.look.x - p.x, p.look.z - p.z);
	const one = trooper
		? // It lies in wait where the ground is soft enough, and stands about where it is not.
			trooperAt(world, p, heading, id, called || !trooperSoft(world).at(p, 2))
		: scoutAt(world, p, heading, id);
	return { ...one, guest: true, hive: true };
}

/** How many waves `run` has beaten, or had behind it as it began. */
const beatenIn = ({ waves }: Run): number =>
	!waves ? 0 : waves.phase === 'fighting' ? waves.index : waves.index + 1;

/** `run` with its hive full again. */
function filled(run: Run, { at }: HiveRules): Run {
	const { hive, hand } = run;
	if (!hive) return run;
	const full: HiveRun = { ...hive, taken: [], beaten: beatenIn(run) };
	// With no Protoculture in the run there is none in here.
	if (!hand || !run.cells) return { ...run, hive: full };
	const spots = cansOf(at);
	const now = (hive.taken ?? []).reduce((h, k) => {
		const { x, z } = spots[k]!;
		return drop(h, { kind: 'cell', hive: k }, { x, y: 0, z }, k, run.clock);
	}, hand);
	return { ...run, hive: full, hand: now };
}

/** The store a step on: filled up by a wave beaten, and `thief`, where one has just been taken from. */
function store(run: Run, kit: HiveRules): { readonly run: Run; readonly thief: Spot | null } {
	const { hive, hand } = run;
	if (!hive || !hand || !run.cells) return { run, thief: null };
	const lying = new Set(
		hand.dropped.map(({ item }) => (item.kind === 'cell' ? item.hive : undefined))
	);
	const had = hive.taken ?? [];
	const gone = Array.from({ length: HIVE.cans.many }, (_, k) => k).filter((k) => !lying.has(k));
	const fresh = gone.find((k) => !had.includes(k));
	// Extra stolen canisters banked into an already-full hive (#4369): taking one sets off the alarm too.
	const hadExtra = hive.extra ?? [];
	const keptExtra = hadExtra.filter((k) => lying.has(k));
	const tookExtra = hadExtra.find((k) => !lying.has(k));
	const changed = fresh !== undefined || keptExtra.length !== hadExtra.length;
	const nextHive: HiveRun = {
		...hive,
		taken: gone,
		...(keptExtra.length ? { extra: keptExtra } : {})
	};
	if (!keptExtra.length && 'extra' in nextHive)
		delete (nextHive as { extra?: readonly number[] }).extra;
	const now = changed ? { ...run, hive: nextHive } : run;
	const thiefSpot =
		fresh !== undefined
			? cansOf(kit.at)[fresh]!
			: tookExtra !== undefined
				? hiveCanAt(kit.at, tookExtra)
				: null;
	return {
		run: beatenIn(run) > (hive.beaten ?? 0) ? filled(now, kit) : now,
		thief: thiefSpot
	};
}

/** Whether a wave up to the one on has had a Shock Trooper in it: then more of them guard the hive. */
const metTroopers = ({ waves }: Run): boolean =>
	Array.from({ length: (waves?.index ?? 0) + 1 }, (_, k) => k).some((k) => trooperCount(k) > 0);

/** Its dead guards left lying, at the most: the oldest go as more come. */
const LEFT_LYING = 4;
/** Every so many of those called is a Shock Trooper, once they have been met. */
const EVERY_TROOPER = 3;

/** Somebody in the chamber brings more guards, the longer the more. They set out out of sight, behind the dome from everybody. */
function called(run: Run, players: readonly Vec3[], rules: RunRules): Run {
	const kit = rules.hive!;
	const { hive } = run;
	if (!hive) return run;
	if (!players.some((p) => inHive(kit.at, p))) {
		// Until it settles, going out and in again is the same raid.
		if (!hive.inside || hive.alarm) return run;
		const { inside, ...calm } = hive;
		void inside;
		return { ...run, hive: calm };
	}
	const was = hive.inside ?? { ms: 0, called: 0 };
	const ms = was.ms + STEP_MS;
	const { firstMs, everyMs, most, mostInvid } = HIVE.calls;
	const due = ms >= firstMs + was.called * everyMs;
	const at = (by: number): Run => ({
		...run,
		hive: { ...hive, inside: { ms, called: was.called + by } }
	});
	const scouts = run.scouts ?? [];
	if (!due || !rules.scouts) return at(0);
	const up = scouts.filter(scoutUp);
	// Enough of them about: this one never comes.
	if (up.filter((s) => s.hive).length >= most || up.length >= mostInvid) return at(1);
	const out = players.filter((p) => !inHive(kit.at, p));
	const { x: dx, z: dz } = { x: Math.sin(kit.at.turn), z: Math.cos(kit.at.turn) };
	const hidden = kit.world.places.rounds
		.slice(0, POSTS)
		// Not in front of the big way in, where whoever is inside would see it come from nowhere.
		.filter((p) => (p.x - kit.at.x) * dx + (p.z - kit.at.z) * dz < HIVE.round * 0.3);
	const off = (p: Spot) => Math.min(Infinity, ...out.map((q) => Math.hypot(q.x - p.x, q.z - p.z)));
	// The furthest from anybody outside; with nobody there, each in turn.
	const turned = hidden.map((_, k) => hidden[(k + was.called * 2) % hidden.length]!);
	const from = turned.reduce<Place | null>(
		(best, p) => (!best || off(p) > off(best) ? p : best),
		null
	);
	if (!from) return at(1);
	const trooper =
		!!rules.scouts.troopers && metTroopers(run) && was.called % EVERY_TROOPER === EVERY_TROOPER - 1;
	const id = Math.max(0, ...scouts.map((s) => s.id)) + 1;
	const dead = scouts.filter((s) => s.hive && s.fell);
	const goes = new Set(dead.slice(0, Math.max(0, dead.length - LEFT_LYING)));
	return {
		...at(1),
		scouts: [...scouts.filter((s) => !goes.has(s)), guardAt(kit, from, id, trooper, true)]
	};
}

/** How fast the town's own canisters come back, of their pace: more slowly once the Invid gather them (#4366). */
const cellPace = ({ hive, waves }: Run): number =>
	hive && (waves?.index ?? 0) >= HIVE.gathers.from ? HIVE.gathers.pace : 1;

/** Whether `p` is in among the flowers of `hive`'s, low enough down to be hidden by them. */
const amongIts = (flowers: readonly Patch[], p: Vec3, radius: number): boolean =>
	p.y < PATCH.tall[1] &&
	flowers.some((f) => f.kind === 'hive' && Math.hypot(f.x - p.x, f.z - p.z) < radius);

/** Whether the hive is calm and its flowers hide whoever is at `p`: no Invid sees them. */
function hides(run: Run, rules: RunRules, p: Vec3): boolean {
	const kit = rules.flowers;
	return (
		!!rules.hive &&
		!run.hive?.alarm &&
		!!kit?.shelter &&
		amongIts(kit.at, p, kit.tuning.shelterRadius)
	);
}

/** The Cyclones others ride (#2427), by the run's own record of them: an engine is an engine. */
function ridden(run: Run, rules: RunRules): Vec3[] {
	const kit = rules.drive;
	return (run.cars ?? []).flatMap((c) => {
		const cls = c.drivenBy !== undefined && kit?.cars.find((o) => o.id === c.id)?.cls;
		return cls && kit.tuning.classes[cls].bike && (c.speed ?? 0) > 0.5
			? [{ x: c.x, y: c.y, z: c.z }]
			: [];
	});
}

/**
 * The hive a step on, before the Invid move: set off by what is near it, or nearer to
 * settling. `players` is where everybody is, `pulses` the protoculture at work.
 */
function hiveStep(
	step: RunStep,
	pulses: readonly Pulse[],
	players: readonly Vec3[],
	rules: RunRules
): RunStep {
	const kit = rules.hive;
	if (!kit || !step.run.hive) return step;
	const { run: stocked, thief } = store(step.run, kit);
	// The first of them is whose step this is: dead, they bring nobody.
	const alive = stocked.death.mia ? players.slice(1) : players;
	const calls = called(stocked, alive, rules);
	// ...and the sleepers in its wall (#4502), who make up for the guards put down in here.
	const up = (calls.scouts ?? []).filter(scoutUp);
	const room = Math.min(
		HIVE.calls.most - up.filter((s) => s.hive).length,
		HIVE.calls.mostInvid - up.length
	);
	step = rules.scouts?.troopers
		? podsWake({ ...step, run: calls }, kit.at, alive, kit.world, room)
		: { ...step, run: calls };
	const { run } = step;
	const near = (p: Spot, by: number) => fromHive(kit.at, p) < by;
	// An engine or a shot: never a cracked cell, nor a plant of their own.
	const loud =
		pulses.find((p) => !p.loose && !p.rooted && near(p.at, HIVE.hears))?.at ??
		ridden(run, rules).find((p) => near(p, HIVE.hears));
	const seen = (run.scouts ?? []).find(
		({ health, alert }) =>
			health.left > 0 &&
			alert.state === 'spotted' &&
			alert.sees &&
			!!alert.at &&
			near(alert.at, HIVE.hears)
	)?.alert.at;
	const at = loud ?? seen ?? (thief && { ...thief, y: 0 });
	const hive = run.hive!;
	const was = hive.alarm;
	const tell = (alarm: HiveRun['alarm']): RunStep => ({
		...step,
		run: { ...run, hive: { ...hive, alarm } }
	});
	if (at) return tell({ at: { x: at.x, y: at.y, z: at.z }, ms: 0, quietMs: 0 });
	if (!was) return step;
	const about = players.some((p) => near(p, HIVE.away));
	const quietMs = about ? 0 : was.quietMs + STEP_MS;
	return tell(quietMs >= HIVE.calmMs ? null : { ...was, ms: was.ms + STEP_MS, quietMs });
}

/** What guard `s` has to go on: only what is by the hive, and where it was set off. */
function guardPulses(run: Run, rules: RunRules, pulses: readonly Pulse[]): readonly Pulse[] {
	const hive = rules.hive!.at;
	const alarm = run.hive?.alarm;
	const near = pulses.filter((p) => fromHive(hive, p.at) < HIVE.hears);
	return alarm && alarm.ms < HIVE.callMs
		? [...near, { at: alarm.at, reach: HIVE.leash * 2, runs: true }]
		: near;
}

/** What a guard is told by a Soldier is nothing to it: it keeps to its hive. */
function untold(s: Scout): Scout {
	if (!s.told) return s;
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.told;
	return out;
}

/** Whether `p` is further from the hive than its guards go after anybody. */
const strays = (rules: RunRules, p: Spot) => fromHive(rules.hive!.at, p) > HIVE.leash;

/**
 * A guard with nobody anywhere near and nothing on its mind: it stands where it is, and
 * costs nothing. So for one on its way out of a pod (#4502). Null for any other, whose own mind steps it.
 */
function idles(s: Scout, run: Run, rules: RunRules, players: readonly Vec3[]): ScoutStep | null {
	const out = hatches(s, rules.hive!.at);
	if (out) return out;
	if (!s.hive || !scoutUp(s) || run.hive?.alarm || s.alert.state !== 'unaware') return null;
	if (s.flight || s.knocked || s.claw || s.health.left < s.health.max) return null;
	if (s.trooper && s.trooper.phase !== 'under' && s.trooper.phase !== 'up') return null;
	if (players.some((p) => fromHive(rules.hive!.at, p) < HIVE.wakes)) return null;
	const { position, heading, before } = s;
	const still = s.speed === 0 && before.position === position && before.heading === heading;
	return { scout: still ? s : { ...s, speed: 0, before: { position, heading } } };
}

/** What the whole step did to the pods in its wall (#4502). */
const struck = (step: RunStep, rules: RunRules): RunStep => podsStruck(step, rules.hive!.at);

/** What is built, with those pods in it. */
const aroundIt = (
	run: Run,
	rules: RunRules,
	world: NonNullable<RunRules['foot']>['world']
): NonNullable<RunRules['foot']>['world'] =>
	run.hive ? podsAround(run.hive.pods, rules.hive!.at, world) : world;

/** What `RunRules.hive` brings with it, for `stepRun`. */
export const HIVE_CODE = {
	begun,
	hides,
	hiveStep,
	struck,
	aroundIt,
	guardPulses,
	untold,
	strays,
	idles,
	cellPace
} as const;
