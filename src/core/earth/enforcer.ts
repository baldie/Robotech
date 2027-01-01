/**
 * The Invid Enforcer (#3426): a slow giant. Everything else on Earth is beaten by getting
 * behind something; this shoots the something. David: "It's less about the number of
 * beams and more about the damage done. Their beams have a slow wind up and should shake
 * the ground if you're near where a beam hits. Enforcers also shake the ground as it
 * walks."
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** Protoculture at work (./feel), as a Scout does, from right across
 *   the town, and an eye 7.5 m up that sees over the low roofs (guide/skill
 *   `INVID_ENFORCER`).
 * - **What it knows.** Where it last saw or felt its quarry, or where somebody over it
 *   pointed (./invidOrders). Never where a quarry it can neither see nor feel is.
 * - **What it can do.** Walk down the middle of the roads (./enforcerWay), turn on the
 *   spot, slower than any of them, and stop. Fly over the houses to another spot on a road,
 *   or over the open sand, where that is sooner than walking (#4163, ./bigFly).
 *   Light the three rounds in each shoulder gun, one after another, and let them all go as
 *   one thick beam (./enforcerBeam) that wrecks the house it hits. Pulse small discs (./invidDiscs) from under its chin.
 * - **What it cares about.** Wrecking whatever is where it has its quarry, from the first
 *   spot on a road its beam gets there from. It gives a place it sees nothing more of so
 *   many beams, and goes back to its rounds. It neither chases, searches nor hides.
 *
 * It turns after its quarry only till the first round is lit. From then until the beam
 * has cooled it stands and faces that way, whatever anybody does: time to get out from in
 * front, and round behind.
 *
 * It is one of `Run.scouts`, by `kind`, its own state on its record (`Scout.enforcer`).
 * Its quarry is handed to `stepEnforcer`. Engine-free, on the fixed tick, nothing random.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { TIERS } from '../combat/damage';
import { skyward } from './airTuning';
import { aloft, ENFORCER_WINGS, falling, hopTo, keptOff, onFeet, unflown } from './bigFly';
import { ALERT, createAlert, stepAlert, type AlertTuning } from '../guide/alert';
import { INVID_ENFORCER } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import { beamLine, housesTo, type BeamLine } from './enforcerBeam';
import { ENFORCER_SIZE, outOf } from './enforcerBody';
import { enforcerGround, roadsOf, WAY } from './enforcerWay';
import { feltFrom, type Pulse } from './feel';
import { holdsFire, type Shelter } from './flowers';
import { discGun, stepDiscGun, type DiscGun } from './invidDiscs';
import { sandAt } from './land';
import { onGround, type OpenGround, type Spot } from './openGround';
import {
	bleeding,
	floorUnder,
	LEFT_ALONE,
	scoutAt,
	scoutUp,
	type Scout,
	type ScoutMind,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';
import { skyOf, type Landing, type Sky } from './scoutFly';

export const ENFORCER = {
	size: ENFORCER_SIZE,
	/** What it takes to put down, and what that is worth to the score: the most of any Invid (#4163). */
	health: 1.3 * TIERS.leader,
	/** Its eye over its feet (m). */
	eye: 7.5,
	/** m/s, and up to it and to a stand (m/s²). Out on the bare sand it steps out. A pilot's walk is 3.2. */
	walk: 2.5,
	sand: 3.5,
	accel: 1.2,
	brake: 2,
	/** Radians a second it turns on the spot; it walks only when it faces nearly the way it goes (radians). */
	turn: 0.625,
	true: 0.35,
	/** m/s up or down over what it treads on. */
	climb: 2,
	/** A footfall every this many metres; turning on the spot, every this many radians. */
	stride: 1.5,
	pivot: 0.3,
	/** It works out its way this often (ms), and where to fire from this often at the most. */
	thinkMs: 500,
	standMs: 1500,
	/** At a place on its rounds inside this (m), where it stands and looks about this long (ms). */
	there: 1.5,
	dwellMs: 3500,
	/** Getting nowhere for this long (ms), it goes somewhere else. */
	stuckMs: 5000,
	/**
	 * Its shoulder guns: at a place this far off, near and far (m). Each of the three
	 * lights takes `lightMs`, and it turns with its quarry through the first alone; the
	 * beam lasts `beamMs`; it stands `coolMs` more; and is not at it again for `restMs`.
	 */
	beam: { near: 13, far: 75, lights: 3, lightMs: 700, beamMs: 2200, coolMs: 1300, restMs: 2000 },
	/** Where the two of them meet, from its middle on the ground (m), and how far over its quarry's soles it aims (m). */
	muzzle: { x: 0, y: 7.5, z: 3 },
	at: 1.1,
	/** Facing it this nearly (radians), it begins. */
	aim: 0.04,
	/**
	 * A jet in the air (#4364), no further from its guns than this (m): it begins facing it this
	 * nearly (radians), and its guns and then its beam follow it, no faster than this (m/s). One that
	 * hangs there is burnt, and one that goes by is not.
	 */
	sky: { far: 104, aim: 0.35, follows: 26 },
	/** Beams it gives a place where it has seen and felt nothing since. */
	tries: 2,
	/** What its beam takes off one of its own in a second, and how often it can hurt its quarry (ms). */
	burns: 24,
	everyMs: 700,
	/** Its chin guns: at somebody it sees this near (m), but not right under it; from there, and then a rest (ms). */
	chin: { near: 4.5, reach: 13, barrels: { side: 0.28, up: 6.7, ahead: 0.95 }, restMs: 1600 }
} as const;

/** The wind-up, whole (ms). */
export const LIGHTS_MS = ENFORCER.beam.lights * ENFORCER.beam.lightMs;

export type EnforcerPhase = 'walk' | 'lights' | 'beam' | 'cool';

/** What is an Enforcer's own. */
export interface EnforcerMind {
	readonly phase: EnforcerPhase;
	/** Ms into it. */
	readonly ms: number;
	/** What it is about to fire at, or is firing at: where it had its quarry. */
	readonly aim: Vec3 | null;
	readonly line: BeamLine | null;
	/** Ms until its shoulder guns, and its chin's, can go again. */
	readonly restMs: number;
	readonly chinMs: number;
	/** Beams given to a place it has seen and felt nothing of since. */
	readonly spent: number;
	/** Ms until its beam can hurt its quarry again. */
	readonly burntMs: number;
	readonly gun: DiscGun;
	readonly target: Vec3 | null;
	readonly bursts: number;
	/** Where it is walking to, by these corners. */
	readonly goal: Spot | null;
	readonly route: readonly Spot[];
	/** Where it had its quarry when it chose that; null on its rounds. */
	readonly after: Vec3 | null;
	/** Ms until it looks for a better spot to stand, and since it last got any nearer. */
	readonly standMs: number;
	readonly stuckMs: number;
	/** Where it means to fly to, as it comes to a stand to (#4163). */
	readonly lifts?: Landing;
	/** Footfalls so far, and a step ago. */
	readonly tread: number;
	readonly treadBefore: number;
	/** Killed (#4167, ./enforcerStep): ms it has been going over, and whether its body has hit the ground. */
	readonly fall?: { readonly ms: number; readonly hit: boolean };
}
export const FRESH: EnforcerMind = {
	phase: 'walk',
	ms: 0,
	aim: null,
	line: null,
	restMs: 0,
	chinMs: 0,
	spent: 0,
	burntMs: 0,
	gun: discGun(),
	target: null,
	bursts: 0,
	goal: null,
	route: [],
	after: null,
	standMs: 0,
	stuckMs: 0,
	tread: 0,
	treadBefore: 0
};

export interface EnforcerSenses {
	/** The protoculture at work. */
	readonly pulses?: readonly Pulse[];
	readonly fallen?: (building: number) => boolean;
	/** Its own plants that it will not fire through (#3586, ./flowers). Absent: none. */
	readonly shelter?: Shelter;
	/** Where the players are, that it never lands on one (#4163): nothing it knows, or goes by. */
	readonly players?: readonly Vec3[];
}

/** What one did this step, besides what any of them does. */
export interface EnforcerStep extends ScoutStep {
	/** A round has come on in each gun: the first, the second or the third. */
	readonly lit?: 1 | 2 | 3;
	/** Its beam is on, this step; `begins`: from this step. */
	readonly sweeps?: BeamLine;
	readonly begins?: true;
	/** Its feet came down here, out of the air. */
	readonly touched?: Vec3;
}

/** Where its beam comes from, as it stands. */
export const muzzleOf = (s: Pick<Scout, 'position' | 'heading'>): Vec3 => outOf(s, ENFORCER.muzzle);
/** ...and its discs. */
export const chinOf = (s: Pick<Scout, 'position' | 'heading'>): readonly Vec3[] => {
	const { side, up, ahead } = ENFORCER.chin.barrels;
	return [-side, side].map((x) => outOf(s, { x, y: up, z: ahead }));
};

/** How far the lights in its shoulder guns have come on, each 0 to 1. */
export function lightsOf({ phase, ms }: EnforcerMind): readonly [number, number, number] {
	const { lightMs, coolMs } = ENFORCER.beam;
	const on = (n: number) =>
		phase === 'lights'
			? // Each comes on quickly, and burns.
				Math.min(1, Math.max(0, (ms - n * lightMs) / 180))
			: phase === 'beam'
				? 1
				: phase === 'cool'
					? Math.max(0, 1 - ms / (coolMs / 2))
					: 0;
	return [on(0), on(1), on(2)];
}

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const over = (p: Vec3, by: number): Vec3 => ({ x: p.x, y: p.y + by, z: p.z });

/** `p` moved to `to`, by no more than `most` (m). */
function after3(p: Vec3, to: Vec3, most: number): Vec3 {
	const d = { x: to.x - p.x, y: to.y - p.y, z: to.z - p.z };
	const k = Math.min(1, most / Math.max(1e-9, Math.hypot(d.x, d.y, d.z)));
	return { x: p.x + d.x * k, y: p.y + d.y * k, z: p.z + d.z * k };
}

/** Its eye in guide/alert's words. */
const EYES: AlertTuning = { ...ALERT, ...INVID_ENFORCER, lookMs: 0 };
/** ...on a jet in the sky (#4364). */
const EYES_UP = skyward(EYES);
const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };

const streets = new WeakMap<ScoutWorld['places'], readonly number[]>();
/** Which of the Scouts' places it goes round: the ends of the roads, and where they cross. */
function roundsOf({ places, layout }: ScoutWorld): readonly number[] {
	let mine = streets.get(places);
	if (!mine) {
		const on = (p: Spot) =>
			layout.streets.some((r) => {
				const [along, across] = r.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
				return Math.abs(across - r.at) < 1e-6 && along >= r.from - 1e-6 && along <= r.to + 1e-6;
			});
		mine = places.rounds.flatMap((p, k) =>
			p.plant === undefined && p.building === undefined && on(p) ? [k] : []
		);
		streets.set(places, mine);
	}
	return mine;
}

/** The place on its rounds most worth the walk: left long, and not far. */
function nextRound(w: ScoutWorld, been: ScoutMind['been'], ms: number, here: Spot, not = -1) {
	let best = 0;
	let most = -Infinity;
	for (const k of roundsOf(w)) {
		if (k === not) continue;
		const left = Math.min((ms - been[k]!) / 1000, 600);
		const worth = left - apart(w.places.rounds[k]!, here) / ENFORCER.walk;
		if (worth <= most) continue;
		most = worth;
		best = k;
	}
	return best;
}

/** One stood at `spot`, on its rounds, knowing nothing. */
export function enforcerAt(
	w: ScoutWorld,
	spot: Spot,
	heading: number,
	id = 1,
	fallen?: (building: number) => boolean
): Scout {
	const s = scoutAt(w, spot, heading, id, fallen);
	const ground = enforcerGround(w.layout, w.world, fallen);
	const position = onGround(ground, ground.free(spot));
	return {
		...s,
		kind: 'enforcer',
		enforcer: FRESH,
		// It has come a long way: it walks before it flies (#4163).
		flyMs: ENFORCER_WINGS.restMs,
		position,
		before: { position, heading },
		health: { max: ENFORCER.health, left: ENFORCER.health },
		mind: { ...s.mind, next: nextRound(w, s.mind.been, 0, position) }
	};
}

type Fallen = (building: number) => boolean;

/** Whether, stood at `here`, its beam is worth firing at `at`: nothing in the way but as many houses as it takes on, which it wrecks (#4293), and never its own plant (`shelter`). */
function reaches(w: ScoutWorld, here: Vec3, at: Vec3, fallen?: Fallen, shelter?: Shelter): boolean {
	const from = muzzleOf({ position: here, heading: toward(here, at) });
	if (shelter?.(here, at) || shelter?.(from, at)) return false;
	const target = over(at, ENFORCER.at);
	const { to } = beamLine(w, from, target);
	return apart(from, to) >= apart(from, target) - 0.5 && !!housesTo(w, from, target, fallen);
}

/** Spots it tries at a time, the nearest it first. */
const TRIES = 40;
/** The spot on a road, near where it is, to fire at `at` from; one it could but for its own plant, if they are in among that; or the nearest to them it can get. */
function standFor(
	w: ScoutWorld,
	ground: OpenGround,
	here: Spot,
	at: Vec3,
	fallen?: Fallen,
	shelter?: Shelter
): Spot {
	const { near, far } = ENFORCER.beam;
	const free = roadsOf(w.layout).spots.filter((p) => apart(ground.free(p), p) < 1e-6);
	const off = (p: Spot) => apart(p, at);
	const spots = free
		.filter((p) => off(p) > near + 2 && off(p) < far - 3)
		.sort((a, b) => apart(a, here) - apart(b, here));
	const first = (clear?: Shelter) =>
		spots
			.filter((p) => !clear?.(p, at))
			.slice(0, TRIES)
			.find((p) => reaches(w, onGround(ground, p), at, fallen));
	const good = first(shelter) ?? (shelter && first());
	return good ?? free.reduce((a, b) => (off(b) < off(a) ? b : a), free[0] ?? here);
}

/** The town as it flies over it (#4163): it lands where it can walk. */
const skyFor = (w: ScoutWorld, ground: OpenGround, fallen?: Fallen): Sky => ({
	...skyOf(w.layout, w.world, fallen, WAY.ground.body),
	ground
});

/** Where a flight toward `goal` could come down, the best first: there, on a road short of it, or on the bare sand. */
function* landings(w: ScoutWorld, ground: OpenGround, here: Spot, goal: Spot): Generator<Spot> {
	const { maxHop, minHop } = ENFORCER_WINGS;
	const long = apart(here, goal);
	if (long <= maxHop) yield ground.free(goal);
	const near = roadsOf(w.layout)
		.spots.filter((p) => apart(p, here) <= maxHop && apart(p, goal) < long - minHop)
		.sort((a, b) => apart(a, goal) - apart(b, goal));
	yield* near.filter((p) => apart(ground.free(p), p) < 1e-6).slice(0, 3);
	const k = Math.min(1, maxHop / Math.max(1, long));
	const out = { x: here.x + (goal.x - here.x) * k, z: here.z + (goal.z - here.z) * k };
	if (sandAt(out.x, out.z) > 0.5) yield ground.free(out);
}

/** One fixed step of `was` in `w`, after `quarry` (null: nobody it could see). */
export function stepEnforcer(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	{ pulses = [], fallen, shelter, players = [] }: EnforcerSenses = {}
): EnforcerStep {
	const t = ENFORCER;
	const { position: here, enforcer: own = FRESH, told } = was;
	const before = { position: here, heading: was.heading };
	if (!scoutUp(was)) {
		const gone = was.roof !== undefined && !!fallen?.(was.roof);
		// Shot out of the air (#4163), or on a roof that has gone from under it.
		const falls = was.flight?.phase === 'air' || !!was.drop || gone;
		if (was.fell && !falls) return { scout: was };
		// Whatever it was about to do, or was doing, is over.
		const { tread, fall } = own;
		const enforcer = { ...FRESH, tread, treadBefore: tread, ...(fall ? { fall } : {}) };
		const scout: Scout = { ...unflown(was), before, speed: 0, enforcer, fell: true };
		const first = was.fell ? {} : { down: here };
		if (!falls) return { ...bleeding(was, scout, w, dtMs), ...first };
		const clear: { -readonly [K in keyof Scout]: Scout[K] } = { ...scout };
		delete clear.roof;
		const sky = skyFor(w, enforcerGround(w.layout, w.world, fallen), fallen);
		const fell = falling(sky, was, clear, dtMs);
		const at = fell.scout.position;
		return {
			...bleeding(was, fell.scout, w, dtMs, { ...at, y: floorUnder(w, at, fallen) }),
			...first,
			...(fell.landed ? { step: at, landed: fell.landed } : {})
		};
	}
	const dt = dtMs / 1000;
	const ground = enforcerGround(w.layout, w.world, fallen);

	/** A jet up in the air (#4364): it neither goes after it nor leaves the ground, and has its beam for one that comes near. */
	const jet = !!quarry?.flying;
	// What it sees, and feels.
	const eye = over(here, t.eye);
	const looked = stepAlert(
		was.alert,
		w.sight,
		eye,
		upright(was.heading),
		quarry ?? NOBODY,
		dtMs,
		jet ? EYES_UP : EYES,
		null
	);
	let { alert } = looked;
	const sees = alert.state === 'spotted' && alert.sees && !!quarry;
	const left = (p: Vec3) => told?.leave.some((l) => apart(l, p) < LEFT_ALONE);
	const felt = feltFrom(
		eye,
		pulses.filter((p) => !p.rooted && !(p.loose && left(p.at)))
	);
	if (felt && !sees) alert = { ...alert, state: 'heard', at: felt.at, ms: 0, unseenMs: 0 };
	const lead = alert.state === 'unaware' ? null : alert.at;
	const off = lead ? apart(lead, here) : Infinity;
	// Right under it, it has nothing to do about them: it goes on its way.
	const gunsOff = (p: Vec3) => Math.hypot(apart(p, here), p.y - here.y - t.muzzle.y);
	const inSky = !!lead && (sees || !!felt) && gunsOff(lead) < t.sky.far;
	const known = lead && (jet ? inSky : off > t.chin.near) ? lead : null;

	let { phase, ms, aim, line, spent, restMs, chinMs, burntMs } = own;
	let { gun, target, bursts, goal, route, after, standMs } = own;
	ms += dtMs;
	restMs = Math.max(0, restMs - dtMs);
	chinMs = Math.max(0, chinMs - dtMs);
	burntMs = Math.max(0, burntMs - dtMs);
	standMs = Math.max(0, standMs - dtMs);
	let more: Partial<EnforcerStep> = {};
	let mind: ScoutMind = {
		...was.mind,
		ms: was.mind.ms + dtMs,
		thinkMs: was.mind.thinkMs - dtMs
	};

	const taken = keptOff(players, ENFORCER_WINGS.room);
	if (was.flight) {
		// Its ball swelling, in the air, or just down (#4163): it looks and feels, and does nothing else.
		const sky = skyFor(w, ground, fallen);
		const { scout, landed } = aloft(sky, was, taken, dtMs, ENFORCER_WINGS, t.turn, lead);
		const rest: { -readonly [K in keyof EnforcerMind]: EnforcerMind[K] } = { ...own };
		delete rest.lifts;
		const now: Scout = {
			...scout,
			before,
			alert,
			mind: { ...mind, way: [], thinkMs: 0 },
			enforcer: {
				...{ ...rest, restMs, chinMs, burntMs, standMs: 0, stuckMs: 0 },
				...{ phase: 'walk', ms, gun: discGun(), goal: null, route: [], after: null },
				treadBefore: own.tread
			}
		};
		const at = now.position;
		const over = scout.flight?.phase === 'air';
		return {
			...bleeding(was, now, w, dtMs, over ? { ...at, y: floorUnder(w, at, fallen) } : at),
			// Heard, and its dust seen, as any big one's landing is (#4393).
			...(landed ? { step: at, landed, touched: at } : {}),
			...(looked.raised ? { raised: looked.raised } : {})
		};
	}

	// Never through its own plant (#3586, #3733): the lights in its guns go out, and the ball at its chin.
	const barred = holdsFire(
		shelter,
		[here, muzzleOf(was), ...chinOf(was)],
		[lead, phase === 'lights' ? aim : null, gun.heldMs === null ? null : target]
	);
	if (barred) {
		gun = discGun();
		if (phase === 'lights') {
			[phase, ms, aim, restMs] = ['walk', 0, null, t.beam.restMs];
			[goal, route, after, standMs] = [null, [], null, 0];
			mind = { ...mind, thinkMs: 0 };
		}
	}

	// Its chin, for somebody close.
	const close = sees && !!known && !jet && !barred && off < t.chin.reach;
	const firing = gun.heldMs !== null;
	const faces = (p: Spot, by: number) => Math.abs(wrap(toward(here, p) - was.heading)) < by;
	if (sees && quarry) target = over(quarry.position, t.at);
	if (phase === 'walk') {
		const pull = !firing && close && !chinMs && faces(known, 0.25);
		if (pull) bursts++;
		const shot = stepDiscGun(gun, { pull, up: true }, dtMs);
		gun = shot.gun;
		if (shot.pairs && target)
			more = {
				fires: { shot: `${was.id}.${bursts}.${mind.ms}`, barrels: chinOf(was), at: target }
			};
		if (firing && gun.heldMs === null) chinMs = t.chin.restMs;
	}

	// Where it goes. After somebody: to where its beam gets to them from, and there it stands.
	const { lightMs, lights, beamMs, coolMs, near, far } = t.beam;
	const idle = phase === 'walk' && gun.heldMs === null && !close;
	const halts = told?.look;
	const inReach = () =>
		!!known &&
		(jet || (off >= (sees ? near : t.chin.near) && off <= far)) &&
		reaches(w, here, known, fallen, shelter);
	let stands = false;
	if (idle && known && !halts) {
		const moved = !after || apart(after, known) > 6;
		if (mind.thinkMs <= 0) {
			mind = { ...mind, way: [], thinkMs: t.thinkMs };
			if (inReach()) [goal, route, after] = [null, [], known];
			else if (!jet && !standMs && (moved || !goal)) {
				const to = standFor(w, ground, here, known, fallen, shelter);
				[goal, route, after] = [to, roadsOf(w.layout).route(here, to), known];
				standMs = t.standMs;
			}
		}
		// There, with its own plant still in the way: it waits for them to come out.
		if (barred && goal && apart(goal, here) < 0.3) [goal, route] = [null, []];
		stands = !!after && !goal;
	} else if (idle && !halts) {
		if (after) [goal, route, after] = [null, [], null];
		const place = w.places.rounds[mind.next];
		const there = !place || (goal !== null && apart(here, goal) < t.there);
		if (there && mind.dwellMs < t.dwellMs) mind = { ...mind, dwellMs: mind.dwellMs + dtMs };
		else if (there) {
			const been = mind.been.map((at, k) => (k === mind.next ? mind.ms : at));
			const next = nextRound(w, been, mind.ms, here, mind.next);
			mind = { ...mind, been, next, dwellMs: 0, thinkMs: 0 };
			goal = null;
		}
		if (!goal) {
			goal = w.places.rounds[mind.next]!;
			route = roadsOf(w.layout).route(here, goal);
			mind = { ...mind, thinkMs: 0 };
		}
	}

	// Its shoulder guns: three lights, the beam, and a while to cool.
	const lined =
		known && stands && !restMs && (!jet || sees) && faces(known, jet ? t.sky.aim : t.aim);
	if (phase === 'walk' && lined && !barred && reaches(w, here, known, fallen, shelter)) {
		[phase, ms] = ['lights', 0];
		aim = known;
		more = { ...more, lit: 1 };
	} else if (phase === 'lights') {
		if (ms <= lightMs && known) aim = known;
		const n = Math.floor(ms / lightMs + 1e-9);
		if (n > Math.floor((ms - dtMs) / lightMs + 1e-9) && n < lights)
			more = { ...more, lit: (n + 1) as 2 | 3 };
		if (ms >= LIGHTS_MS - 1e-6 && aim) {
			[phase, ms, burntMs] = ['beam', 0, 0];
			more = { ...more, begins: true };
		}
	} else if (phase === 'beam' && ms >= beamMs - 1e-6) {
		[phase, ms, line] = ['cool', 0, null];
		// Nothing more seen or felt of them since: it gives a place so many.
		const same = !!aim && !!lead && !sees && !felt && apart(aim, lead) < 1;
		spent = same ? spent + 1 : 0;
		if (spent >= t.tries) [alert, spent] = [createAlert(), 0];
	} else if (phase === 'cool' && ms >= coolMs - 1e-6) {
		[phase, ms, aim, restMs] = ['walk', 0, null, t.beam.restMs];
		[goal, route, after] = [null, [], null];
		mind = { ...mind, thinkMs: 0 };
	}
	// After a jet it swings on, as slowly as that is (#4364).
	const swings =
		jet && sees && inSky && !!aim && (phase === 'beam' || (phase === 'lights' && ms > lightMs));
	if (swings) aim = after3(aim!, lead!, t.sky.follows * dt);
	if (phase === 'beam' && aim) {
		// Straight ahead, as far off as that is: what is in the way of it now is ./enforcerStep's to find.
		const at = outOf(was, { x: 0, y: aim.y - here.y + t.at, z: apart(aim, here) });
		line = beamLine(w, muzzleOf(was), at);
		more = { ...more, sweeps: line };
	}

	// Its body: turned on the spot, and then straight on.
	const walks = idle && phase === 'walk' && !halts && !stands && !!goal;
	while (route.length > 1 && apart(route[0]!, here) < 0.3) {
		route = route.slice(1);
		mind = { ...mind, way: [] };
	}
	const corner = walks ? route[0] : undefined;
	if (corner && (!mind.way.length || mind.thinkMs <= 0)) {
		const way = ground.straight(here, corner) ? [corner] : ground.way(here, corner);
		mind = { ...mind, way, thinkMs: known ? mind.thinkMs : t.thinkMs };
	}
	let { way } = mind;
	while (way.length && apart(way[0]!, here) < 0.05) way = way.slice(1);
	// As near as it can get to a corner something stands on: on to the next.
	if (corner && !way.length && route.length > 1) route = route.slice(1);
	mind = { ...mind, way: walks ? way : [] };
	const next = walks ? way[0] : undefined;
	const place = w.places.rounds[mind.next];
	const face =
		next ??
		(phase === 'walk'
			? (halts ?? (known && (stands || close || firing) ? known : (place?.look ?? null)))
			: swings || (phase === 'lights' && ms <= lightMs)
				? aim
				: null);
	const turned =
		face && apart(face, here) > 0.05
			? clamp(wrap(toward(here, face) - was.heading), -t.turn * dt, t.turn * dt)
			: 0;
	const heading = turned ? wrap(was.heading + turned) : was.heading;
	const long = next ? apart(next, here) : 0;
	// By air, where that is sooner (#4163): it looks into it once a second, and first comes to a stand.
	let { lifts } = own;
	const top = sandAt(here.x, here.z) > 0.5 ? t.sand : t.walk;
	if (!walks || jet) lifts = undefined;
	else if (
		!lifts &&
		!jet &&
		goal &&
		!was.flyMs &&
		Math.floor(mind.ms / 1000) > Math.floor(was.mind.ms / 1000)
	) {
		const corners = route.length ? route : [goal];
		const walk = corners.reduce((d, p, k) => d + apart(p, k ? corners[k - 1]! : here), 0);
		const going = { here, goal, walk, pace: top, lead, taken };
		const spots = landings(w, ground, here, goal);
		lifts = hopTo(skyFor(w, ground, fallen), going, spots, ENFORCER_WINGS) ?? undefined;
	}
	const ready = !!next && Math.abs(wrap(toward(here, next) - heading)) < t.true;
	const wish = ready && !lifts ? Math.min(top, Math.max(0.4, Math.sqrt(2 * t.brake * long))) : 0;
	const speed =
		phase !== 'walk' ? 0 : eased(was.speed, wish, (wish > was.speed ? t.accel : t.brake) * dt);
	const gone = ready ? Math.min(speed * dt, long) : 0;
	const k = long > 0 ? gone / long : 0;
	const x = next ? here.x + (next.x - here.x) * k : here.x;
	const z = next ? here.z + (next.z - here.z) * k : here.z;
	const position = { x, y: eased(here.y, ground.height(x, z), t.climb * dt), z };

	// Getting nowhere: somewhere else, then.
	let stuckMs = walks && !lifts && gone < 1e-4 && !turned ? own.stuckMs + dtMs : 0;
	if (stuckMs > t.stuckMs) {
		stuckMs = 0;
		if (after) alert = createAlert();
		else {
			const been = mind.been.map((at, n) => (n === mind.next ? mind.ms : at));
			mind = { ...mind, been, next: nextRound(w, been, mind.ms, here, mind.next), dwellMs: 0 };
		}
		[goal, route, after] = [null, [], null];
	}

	const tread = own.tread + Math.max(gone / t.stride, Math.abs(turned) / t.pivot);
	const steps = Math.floor(tread) > Math.floor(own.tread);
	return {
		...bleeding(
			was,
			{
				...onFeet(was, (was.flyMs ?? 0) - dtMs, lifts && speed < 0.05 ? lifts : null),
				before,
				position,
				heading,
				speed: ready ? speed : 0,
				walked: was.walked + gone,
				alert,
				mind,
				enforcer: {
					...{ phase, ms, aim, line, spent, restMs, chinMs, burntMs },
					...{ gun, target, bursts, goal, route, after, standMs, stuckMs },
					tread,
					treadBefore: own.tread,
					...(lifts ? { lifts } : {})
				}
			},
			w,
			dtMs
		),
		...(steps ? { step: position } : {}),
		...(looked.raised ? { raised: looked.raised } : {}),
		...more
	};
}
