/**
 * The Invid Shock Trooper (#3425): the one that makes you look down. David: "The
 * shock troopers could burrow underground in order to ambush". It goes under grass
 * and sand, comes up near where you were last noticed, fires one burst of discs from
 * where it sits half out of the ground, and goes under again.
 *
 * By Decision 0021 it is given senses, things it can do and things it cares about:
 *
 * - **What it senses.** Under the ground, shaking and nothing else (`Shake`): running
 *   feet, a Cyclone's engine, its armour on the move, a blast. Whoever walks, or
 *   stands still, it cannot tell from nobody. Up top, its eye (guide/skill
 *   `INVID_TROOPER`).
 * - **What it knows.** Where it last felt or saw its quarry and which way that was
 *   going, or where somebody over it pointed (./invidOrders). Never where a quarry it
 *   can neither feel nor see has gone.
 * - **What it can do.** Dig along under soft ground (./softGround), faster than a
 *   sprint, pushing up a ridge; pass deep under what is hard, where no ridge shows and
 *   it cannot come up; break out, turn where it sits, fire one burst (./invidDiscs),
 *   dig in.
 * - **What it cares about.** A spot 15 to 25 m from where it has its quarry, to one
 *   side or behind the way that was going, that it could see and fire from.
 *
 * It never comes up without a ridge and then a swell of the ground, a second of it.
 * Nor nearer its quarry than `near`: that is this module's rule for it (`crowded`), as
 * where a wave comes down is ./skyfall's, and tells it nothing but to try elsewhere.
 *
 * It is one of `Run.scouts`, by `kind`, its own state on its record
 * (`Scout.trooper`). Its quarry is handed to `stepTrooper`. Engine-free, on the fixed
 * tick, nothing random.
 *
 * Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { TIERS } from '../combat/damage';
import {
	ALERT,
	clearLine,
	createAlert,
	stepAlert,
	type Alert,
	type AlertTuning
} from '../guide/alert';
import { INVID_TROOPER } from '../guide/skill';
import { clamp, type Quat, type Vec3 } from '../math';
import { outwards, RINGS } from './land';
import { holdsFire, type Shelter } from './flowers';
import { beside, HOUSE_FALL, type Rumble } from './houseHarm';
import { discGun, stepDiscGun, type DiscGun } from './invidDiscs';
import { stepOn, type Spot } from './openGround';
import { softGround, type SoftGround } from './softGround';
import {
	bleeding,
	scoutAt,
	scoutUp,
	stepKnocked,
	TROOPER_SIZE,
	unKnocked,
	type Scout,
	type ScoutQuarry,
	type ScoutStep,
	type ScoutWorld
} from './scout';

export const TROOPER = {
	size: TROOPER_SIZE,
	/** What it takes to put down: two Scouts' worth. A mine right under it does it, or two seconds of the armour's guns. */
	health: 2 * TIERS.grunt,
	/** How far its feet are under the ground (m): right under it, and sat half out of it. */
	sunk: { under: 5.2, sits: 1.9 },
	/** Climbing out as far as it sits, and digging back in from there (ms). */
	climbMs: 2000,
	/** m/s under the ground: on its rounds, and after somebody. A pilot's sprint is 8.5. */
	speed: { rounds: 7, hunt: 10.5 },
	accel: 14,
	/** Radians a second it turns where it sits. */
	turn: 1.7,
	/** The ground swells and spits dirt this long before it breaks out (ms). */
	swellMs: 1100,
	/** It comes up this far from where it has its quarry (m), and never nearer them than `near`. */
	spot: { near: 15, far: 25 },
	/** ...at least this far round from the way they were going (radians): beside them or behind. */
	round: (75 * Math.PI) / 180,
	/** Soft ground it needs round it to come up (m), and the ridge it always pushes up to there first (m). */
	room: 2.4,
	ridge: 9,
	/** Two of them come up this far from each other, and one this far from where it last did (m). */
	apart: 10,
	/** Up, it looks about this long for somebody before it digs in again (ms). */
	lookMs: 2600,
	/** From digging in to when it can come up again (ms). */
	restMs: 5000,
	/** What it felt or was told, it gives up on after this long (ms). */
	forgetMs: 25_000,
	/** It works out where to go this often (ms). */
	thinkMs: 250,
	/** At a place on its rounds it lies still this long (ms). Its rounds keep this far in (m, land `outwards`). */
	dwellMs: 2500,
	rounds: RINGS.green[1],
	/** Its eye over its feet, and its two barrels: how far to each side of its middle, up from its feet and ahead (m). */
	eye: 3.5,
	barrels: { side: 1.307, up: 4.04, ahead: 1.03 },
	/** It fires at this far over its quarry's soles (m). */
	at: 1.1
} as const;

export type TrooperPhase = 'under' | 'swell' | 'climb' | 'up' | 'dig';

/** Where it is going to come up, and where its ridge there starts from. */
export interface Ambush {
	readonly at: Vec3;
	readonly from: Spot;
}

/** What is a Shock Trooper's own. */
export interface TrooperMind {
	readonly phase: TrooperPhase;
	readonly ms: number;
	/** How far its feet are under the ground (m), and were a step ago. */
	readonly sunk: number;
	readonly sunkBefore: number;
	/** It is shallow, and pushes the ground up over it. */
	readonly ridge: boolean;
	/** Metres of ridge since it was last deep. */
	readonly run: number;
	readonly spot: Ambush | null;
	/** Where it last came up. */
	readonly last: Spot | null;
	/** Which way its quarry was going (a unit), if it was. */
	readonly fled: Spot | null;
	/** Ms until it can come up again. */
	readonly restMs: number;
	readonly gun: DiscGun;
	/** What its gun is on, and how many bursts it has fired. */
	readonly target: Vec3 | null;
	readonly bursts: number;
	/** What it had left to lose a step ago. */
	readonly health: number;
}

/** Something that shakes the ground, and how far off that is felt (m). */
export interface Shake {
	readonly at: Vec3;
	readonly reach: number;
}

export interface TrooperSenses {
	readonly shakes?: readonly Shake[];
	/** The rest of the Invid that are up. */
	readonly others?: readonly Scout[];
	/** Whether a spot is too near its quarry to come up at: the place's own rule, nothing it knows. */
	readonly crowded?: (p: Spot) => boolean;
	readonly fallen?: (building: number) => boolean;
	readonly rumbles?: readonly Rumble[];
	/** Its own plants that it will not fire through (#3586, ./flowers). Absent: none. */
	readonly shelter?: Shelter;
}

/** What one did this step, besides what any of them does. */
export interface TrooperStep extends ScoutStep {
	/** The ground has begun to swell here; it has broken out here; it is digging in here. */
	readonly swells?: Vec3;
	readonly breaks?: Vec3;
	readonly digs?: Vec3;
	/** Its ridge has gone on another stretch, to here. */
	readonly ridged?: Vec3;
	/** A pair of discs is let go: from here, at that. */
	readonly fires?: {
		readonly shot: string;
		readonly barrels: readonly Vec3[];
		readonly at: Vec3;
		/** A Royal Command Battloid's (#3432, ./royal). */
		readonly who?: 'royalCommand';
	};
}

/** Its barrels, sat as it is. */
export function barrelsAt(s: Scout): readonly Vec3[] {
	const { side, up, ahead } = TROOPER.barrels;
	const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
	const y = s.position.y + up - (s.trooper?.sunk ?? 0);
	return [-side, side].map((x) => ({
		x: s.position.x + sin * ahead + cos * x,
		y,
		z: s.position.z + cos * ahead - sin * x
	}));
}

/** One under the ground at `spot`, on its rounds, knowing nothing; `standing`: on it, about to dig in. */
export function trooperAt(
	w: ScoutWorld,
	spot: Spot,
	heading: number,
	id = 1,
	standing = false,
	fallen?: (building: number) => boolean
): Scout {
	const s = scoutAt(w, spot, heading, id, fallen);
	const sunk = standing ? 0 : TROOPER.sunk.under;
	return {
		...s,
		kind: 'shockTrooper',
		health: { max: TROOPER.health, left: TROOPER.health },
		trooper: {
			phase: standing ? 'dig' : 'under',
			ms: 0,
			sunk,
			sunkBefore: sunk,
			ridge: false,
			run: 0,
			spot: null,
			last: null,
			fled: null,
			restMs: 0,
			gun: discGun(),
			target: null,
			bursts: 0,
			health: TROOPER.health
		}
	};
}

/** Its eye in guide/alert's words. */
const EYES: AlertTuning = { ...ALERT, ...INVID_TROOPER, lookMs: 0 };
const NOBODY: ScoutQuarry = { position: { x: 1e9, y: 0, z: 0 }, afoot: true };

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const toward = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
const eased = (v: number, to: number, most: number) => v + clamp(to - v, -most, most);
const upright = (yaw: number): Quat => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const WAYS = 16;
const round = (p: Spot, a: number, by: number): Spot => ({
	x: p.x + Math.sin(a) * by,
	z: p.z + Math.cos(a) * by
});

/** The nearest of `shakes` it feels from `here`. */
function feels(here: Vec3, shakes: readonly Shake[]): Shake | null {
	let best: Shake | null = null;
	let least = Infinity;
	for (const s of shakes) {
		const d = Math.hypot(s.at.x - here.x, s.at.y - here.y, s.at.z - here.z);
		if (d > s.reach || d >= least) continue;
		best = s;
		least = d;
	}
	return best;
}

const yards = new WeakMap<ScoutWorld['places'], readonly number[]>();
/** Which of the Scouts' places it goes round: those of the town it can lie under. */
function roundsOf({ places }: ScoutWorld, soft: SoftGround): readonly number[] {
	let mine = yards.get(places);
	if (!mine) {
		mine = places.rounds.flatMap((p, k) =>
			p.plant === undefined && outwards(p.x, p.z) < TROOPER.rounds && soft.at(p, 1) ? [k] : []
		);
		yards.set(places, mine);
	}
	return mine;
}

/** The place on its rounds most worth going to: left long, not far, and none of the others' own. */
function nextRound(
	w: ScoutWorld,
	soft: SoftGround,
	{ mind, position }: Pick<Scout, 'mind' | 'position'>,
	others: readonly Scout[]
): number | null {
	const taken = others.flatMap((s) => (s.trooper ? [s.mind.next] : []));
	let best: number | null = null;
	let most = -Infinity;
	for (const k of roundsOf(w, soft)) {
		if (taken.includes(k) || k === mind.next) continue;
		const left = Math.min((mind.ms - mind.been[k]!) / 1000, 600);
		const worth = left - apart(w.places.rounds[k]!, position) / TROOPER.speed.rounds;
		if (worth <= most) continue;
		most = worth;
		best = k;
	}
	return best;
}

/** Whether a spot is out in front of somebody going `fled`'s way. */
const ahead = ({ at, lead }: { readonly at: Spot; readonly lead: Spot }, fled: Spot | null) =>
	!!fled && Math.abs(wrap(toward(lead, at) - Math.atan2(fled.x, fled.z))) < TROOPER.round;

/** Whether `spot` will not do for somebody now at `lead`: too near them, too far, or in front. */
function misses(spot: Ambush, lead: Vec3, fled: Spot | null): boolean {
	const off = apart(spot.at, lead);
	const { near, far } = TROOPER.spot;
	return off < near || off > far || ahead({ at: spot.at, lead }, fled);
}

/**
 * Where it means to come up after somebody it has at `lead`: soft all round, beside or
 * behind the way they were going (`fled`), its ridge there on soft ground all the way. Of
 * those, one it could see them and fire from (`shelter`), near where it is already. Null: there is nowhere.
 */
export function ambush(
	w: ScoutWorld,
	soft: SoftGround,
	{
		here,
		lead,
		fled,
		taken,
		shelter
	}: {
		readonly here: Spot;
		readonly lead: Vec3;
		readonly fled: Spot | null;
		/** Where others mean to, and it last did. */
		readonly taken: readonly Spot[];
		readonly shelter?: Shelter | undefined;
	}
): Ambush | null {
	const { near, far } = TROOPER.spot;
	const from = toward(lead, here);
	const tries: { readonly p: Spot; readonly cost: number }[] = [];
	for (const off of [near + 1, (near + far) / 2, far - 1])
		for (let k = 0; k < WAYS; k++) {
			const a = from + (k / WAYS) * 2 * Math.PI;
			const p = round(lead, a, off);
			if (ahead({ at: p, lead }, fled)) continue;
			if (taken.some((q) => apart(p, q) < TROOPER.apart)) continue;
			tries.push({ p, cost: apart(here, p) });
		}
	tries.sort((a, b) => a.cost - b.cost);
	let blind: Ambush | null = null;
	for (const { p } of tries) {
		if (!soft.at(p, TROOPER.room)) continue;
		const run = runIn(soft, p, here);
		if (!run) continue;
		const at = { x: p.x, y: soft.ground.height(p.x, p.z), z: p.z };
		const spot = { at, from: run };
		const eye = { ...at, y: at.y + TROOPER.eye - TROOPER.sunk.sits };
		if (!shelter?.(p, lead) && clearLine(w.sight, eye, { ...lead, y: lead.y + TROOPER.at }))
			return spot;
		blind ??= spot;
	}
	return blind;
}

/** Where its ridge to `p` starts from, on the side it comes from if it can: soft from there on. */
function runIn(soft: SoftGround, p: Spot, here: Spot): Spot | null {
	const from = toward(p, here);
	for (let k = 0; k < WAYS; k++) {
		const a = from + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / WAYS);
		const q = round(p, a, TROOPER.ridge + 1);
		if (soft.along(q, p)) return q;
	}
	return null;
}

/** One fixed step of `was` in `w`, after `quarry` (null: nobody it could see). */
export function stepTrooper(
	was: Scout,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	senses: TrooperSenses = {}
): TrooperStep {
	const before = { position: was.position, heading: was.heading };
	const own = was.trooper!;
	if (!scoutUp(was)) {
		if (was.fell) return { scout: was };
		// What it had begun to fire is over.
		const trooper = { ...own, sunkBefore: own.sunk, gun: discGun(), ridge: false };
		const scout: Scout = { ...unKnocked(was), before, speed: 0, trooper, fell: true };
		return { ...bleeding(was, scout, w, dtMs), down: was.position };
	}
	const now: Scout = {
		...was,
		before,
		mind: { ...was.mind, ms: was.mind.ms + dtMs, thinkMs: was.mind.thinkMs - dtMs }
	};
	const mine: TrooperMind = {
		...own,
		ms: own.ms + dtMs,
		sunkBefore: own.sunk,
		restMs: Math.max(0, own.restMs - dtMs),
		health: was.health.left
	};
	if (was.knocked && mine.phase !== 'under' && mine.phase !== 'swell') {
		const soft = softGround(w.layout, w.world, senses.fallen);
		const dt = dtMs / 1000;
		const speed = Math.hypot(was.knocked.vx, was.knocked.vz);
		const to = { x: was.position.x + was.knocked.vx * dt, z: was.position.z + was.knocked.vz * dt };
		const stepped = speed > 1e-6 ? stepOn(soft.ground, was.position, to, speed * dt) : was.position;
		const spot = soft.at(stepped, 0.6) ? stepped : was.position;
		const position = { x: spot.x, y: soft.ground.height(spot.x, spot.z), z: spot.z };
		const next = stepKnocked(was.knocked, dtMs);
		const scout: Scout = {
			...unKnocked(now),
			position,
			speed: 0,
			trooper: { ...mine, gun: discGun(), ridge: false },
			...(next ? { knocked: next } : {})
		};
		return bleeding(was, scout, w, dtMs);
	}
	return mine.phase === 'under' || mine.phase === 'swell'
		? below(now, mine, w, dtMs, senses)
		: above(now, mine, quarry, w, dtMs, senses);
}

/** What it knows a step on, by what it feels through the ground. */
function felt(
	{ alert, position }: Scout,
	fled: Spot | null,
	shakes: readonly Shake[],
	dtMs: number
): { readonly alert: Alert; readonly fled: Spot | null } {
	const shake = feels(position, shakes);
	if (shake) {
		const { at } = alert;
		const [dx, dz] = at ? [shake.at.x - at.x, shake.at.z - at.z] : [0, 0];
		const gone = Math.hypot(dx, dz);
		// Two shakes running, a step on from each other: which way they go. A leap is somewhere else.
		const runs = alert.state === 'heard' && alert.ms === 0 && gone > 1e-3 && gone < 2;
		return {
			alert: { ...createAlert(), state: 'heard', at: shake.at },
			fled: runs ? { x: dx / gone, z: dz / gone } : gone > 2 ? null : fled
		};
	}
	if (alert.state === 'unaware') return { alert, fled };
	const ms = alert.ms + dtMs;
	if (ms > TROOPER.forgetMs) return { alert: createAlert(), fled: null };
	return { alert: { ...alert, state: 'heard', sees: false, seeMs: 0, ms }, fled };
}

/** `s`, under the ground, with `shakes` felt after it has moved. */
export function shaken(s: Scout, shakes: readonly Shake[]): Scout {
	const { trooper } = s;
	if (!trooper || !scoutUp(s) || (trooper.phase !== 'under' && trooper.phase !== 'swell')) return s;
	const { alert, fled } = felt(s, trooper.fled, shakes, 0);
	return { ...s, alert, trooper: { ...trooper, fled } };
}

/** Under the ground: digging along, or with the ground swelling over it. */
function below(
	was: Scout,
	own: TrooperMind,
	w: ScoutWorld,
	dtMs: number,
	{ shakes = [], others = [], crowded = () => false, fallen, shelter }: TrooperSenses
): TrooperStep {
	const t = TROOPER;
	const { position: here } = was;
	const soft = softGround(w.layout, w.world, fallen);
	const { alert, fled } = felt(was, own.fled, shakes, dtMs);
	const lead = alert.at;
	let { mind } = was;
	const said = (scout: Scout, more: Partial<TrooperStep> = {}): TrooperStep => ({
		// Its way under here drips nothing on the ground over it.
		...bleeding({ ...was, walked: scout.walked }, scout, w, dtMs),
		...more
	});

	if (own.phase === 'swell') {
		// Its quarry has come right up to it: that will not do, and it tries elsewhere.
		if (crowded(here) || !soft.at(here, t.room))
			return said({
				...was,
				alert,
				mind: { ...mind, thinkMs: t.thinkMs * 4 },
				trooper: { ...own, phase: 'under', ms: 0, spot: null, last: here, fled }
			});
		const out = own.ms >= t.swellMs;
		return said(
			{
				...was,
				alert,
				trooper: { ...own, fled, ...(out ? { phase: 'climb' as const, ms: 0, last: here } : {}) }
			},
			out ? { breaks: here } : {}
		);
	}

	// Where it means to come up: thought of again once its quarry is somewhere else.
	let { spot } = own;
	if (!lead) spot = null;
	else if ((!spot || misses(spot, lead, fled)) && mind.thinkMs <= 0) {
		const theirs = others.flatMap((s) => (s.trooper?.spot ? [s.trooper.spot.at] : []));
		const up = others.flatMap((s) =>
			s.trooper && s.trooper.phase !== 'under' ? [s.position] : []
		);
		const taken = [...theirs, ...up, ...(own.last ? [own.last] : [])];
		spot = ambush(w, soft, { here, lead, fled, taken, shelter });
		mind = spot
			? { ...mind, way: [], thinkMs: 0 }
			: { ...mind, way: soft.ground.way(here, lead), thinkMs: t.thinkMs * 4 };
	}

	// The way there: to where its ridge starts, and on along that.
	let goal: Spot | null;
	// Called (./invidOrders), it stops and waits for the word.
	if (was.told?.look) goal = null;
	else if (spot)
		goal =
			own.run + apart(here, spot.at) > t.ridge + 0.5 && soft.along(here, spot.at)
				? spot.at
				: spot.from;
	// Nowhere to come up at them: near them all the same, till it forgets them.
	else if (lead) goal = apart(lead, here) > t.spot.far ? lead : null;
	else {
		let place = w.places.rounds[mind.next];
		const arrived = !!place && apart(place, here) < 1;
		const lies = arrived || !roundsOf(w, soft).includes(mind.next);
		const dwellMs = lies ? mind.dwellMs + dtMs : 0;
		mind = { ...mind, dwellMs };
		if (lies && (!arrived || dwellMs >= t.dwellMs)) {
			const been = mind.been.map((ms, k) => (k === mind.next ? mind.ms : ms));
			const next = nextRound(w, soft, was, others);
			if (next !== null) {
				mind = { ...mind, been, next, dwellMs: 0, thinkMs: 0 };
				place = w.places.rounds[next];
			}
		}
		goal = place && apart(place, here) >= 1 ? place : null;
	}
	if (!goal) mind = { ...mind, way: [] };
	else if (spot && goal === spot.at) mind = { ...mind, way: [goal] };
	else if (mind.thinkMs <= 0)
		mind = { ...mind, way: soft.ground.way(here, goal), thinkMs: t.thinkMs };

	// Its body, along that.
	const dt = dtMs / 1000;
	let { way } = mind;
	const left = way.reduce((d, p, k) => d + apart(p, k ? way[k - 1]! : here), 0);
	const top = lead ? t.speed.hunt : t.speed.rounds;
	const wish = Math.min(top, Math.sqrt(2 * t.accel * left));
	const speed = eased(was.speed, wish, t.accel * dt * (wish < was.speed ? 2 : 1));
	let go = Math.min(speed * dt, left);
	let at: Spot = here;
	while (way.length && go > 0) {
		const d = apart(at, way[0]!);
		if (d > go) {
			at = round(at, toward(at, way[0]!), go);
			break;
		}
		[at] = way as [Spot];
		way = way.slice(1);
		go -= d;
	}
	mind = { ...mind, way };
	const gone = apart(at, here);
	const position = { x: at.x, y: soft.ground.height(at.x, at.z), z: at.z };
	const ridge = soft.at(at, 0.6);
	const run = ridge ? own.run + gone : 0;
	const walked = was.walked + gone;
	const there = !!spot && apart(at, spot.at) < 0.05;
	const swells = there && own.restMs <= 0 && run >= t.ridge && !crowded(at) && soft.at(at, t.room);
	// There, and it will not do: it goes and tries another.
	const elsewhere = there && !swells && own.restMs <= 0;
	const stretch = 4;
	const ridged = ridge && Math.floor(walked / stretch) > Math.floor(was.walked / stretch);
	return said(
		{
			...was,
			position,
			heading: gone > 1e-6 ? toward(here, at) : was.heading,
			speed,
			walked,
			alert,
			mind: elsewhere ? { ...mind, thinkMs: t.thinkMs * 4 } : mind,
			trooper: {
				...own,
				ridge,
				run,
				fled,
				spot: elsewhere ? null : spot,
				...(elsewhere ? { last: { x: at.x, z: at.z } } : {}),
				...(swells ? { phase: 'swell' as const, ms: 0 } : {})
			}
		},
		{ ...(swells ? { swells: position } : {}), ...(ridged ? { ridged: position } : {}) }
	);
}

/** Out of the ground, on its way out or on its way back in. */
function above(
	was: Scout,
	own: TrooperMind,
	quarry: ScoutQuarry | null,
	w: ScoutWorld,
	dtMs: number,
	{ rumbles = [], shelter }: TrooperSenses
): TrooperStep {
	const t = TROOPER;
	const { position: here } = was;
	const { under, sits } = t.sunk;
	const dig = ((under - sits) * dtMs) / t.climbMs;
	const eye = { x: here.x, y: here.y + t.eye - own.sunk, z: here.z };
	const looked =
		own.phase === 'dig'
			? { alert: was.alert, raised: null }
			: stepAlert(
					was.alert,
					w.sight,
					eye,
					upright(was.heading),
					quarry ?? NOBODY,
					dtMs,
					EYES,
					null
				);
	let { alert } = looked;
	const sees = alert.state === 'spotted' && alert.sees && !!quarry;
	let { phase, ms, sunk, gun, target, bursts, restMs } = own;
	let more: Partial<TrooperStep> = {};
	const digsIn = () => {
		phase = 'dig';
		ms = 0;
		gun = discGun();
		restMs = t.restMs;
		more = { ...more, digs: here };
	};

	// It faces who it has, and looks about where it had them.
	const { at } = alert;
	const about = sees || phase !== 'up' ? 0 : 0.7 * Math.sin((ms / t.lookMs) * 2 * Math.PI);
	const facing = at && apart(at, here) > 0.3 ? toward(here, at) + about : was.heading;
	const off = wrap(facing - was.heading);
	const most = phase === 'dig' ? 0 : (t.turn * dtMs) / 1000;
	const heading = wrap(was.heading + clamp(off, -most, most));
	const turned = { ...was, heading };

	if (phase === 'climb') {
		sunk = Math.max(sits, sunk - dig);
		if (sunk <= sits) [phase, ms] = ['up', 0];
	} else if (phase === 'dig') {
		// The first of it, just down out of the sky, is a puff too.
		if (own.ms <= dtMs && own.sunk === 0) more = { digs: here };
		sunk = Math.min(under, sunk + dig);
		if (sunk >= under) [phase, ms] = ['under', 0];
	}
	const falls = rumbles.some((r) => beside(r.plan, here, HOUSE_FALL.near + HOUSE_FALL.clear));
	if (falls && (phase === 'climb' || phase === 'up')) digsIn();
	else if (own.phase === 'up') {
		if (sees) target = { ...quarry.position, y: quarry.position.y + t.at };
		const firing = gun.heldMs !== null;
		const hurt = own.health < was.trooper!.health;
		const barrels = barrelsAt({ ...turned, trooper: { ...own, sunk } });
		// Never through its own plant (#3586): the ball goes out, and what is left of a burst with it.
		const barred = holdsFire(shelter, [here, ...barrels], [alert.at, firing ? target : null]);
		if (firing && !gun.gone && hurt) digsIn();
		else {
			const pull = !firing && !barred && sees && Math.abs(off) < 0.25;
			const shot = stepDiscGun(gun, { pull, up: !barred }, dtMs);
			gun = shot.gun;
			if (pull) bursts++;
			if (shot.pairs && target) {
				more = { fires: { shot: `${was.id}.${bursts}.${ms}`, barrels, at: target } };
			}
			if (firing && !barred && gun.heldMs === null) {
				digsIn();
				// It saw where they were: that is where it has them now.
				if (alert.at) alert = { ...createAlert(), state: 'heard', at: alert.at };
			} else if (gun.heldMs === null && (!sees || barred) && ms > t.lookMs) {
				digsIn();
				// There is nobody there; or there is, and it tries from somewhere else.
				alert = sees && at ? { ...createAlert(), state: 'heard', at } : createAlert();
			}
		}
	}
	const buriedNow = phase === 'under';
	return {
		...bleeding(
			was,
			{
				...turned,
				speed: 0,
				alert,
				mind: { ...was.mind, way: [], thinkMs: 0 },
				trooper: {
					...own,
					phase,
					ms,
					sunk,
					gun,
					target,
					bursts,
					restMs,
					ridge: false,
					// The way they were going when it last came up is long past.
					...(buriedNow ? { run: 0, spot: null, fled: null } : {})
				}
			},
			w,
			dtMs
		),
		...(looked.raised ? { raised: looked.raised } : {}),
		...more
	};
}
