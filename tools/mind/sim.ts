/**
 * The headless training sim for the learned Regult (#627): Macross City from
 * the engine-free core (the same layout, the same body, the same senses as
 * the game), a quarry on a simple scripted mover, and the drives that reward
 * it. Nothing in here tells the Regult what to do.
 *
 * - **The quarry** is either the pilot on foot (quiet, small, flees when it
 *   sees the pod, never shoots) or the Veritech in Battloid (loud footfalls,
 *   stops and shoots back when it sees the pod, crushes the odd parked car
 *   and so sets its alarm off). Both walk the street grid.
 * - **Car alarms** are world sounds: a car the Regult or the Veritech crushes
 *   sounds for `CAR_ALARM.runMs` (core/audio/carAlarm) and carries `ALARM_REACH`.
 * - **Or no one to find** (#697): the pilot hides indoors, 900 to 1,800 m
 *   off, still and silent, for a longer episode. The game has long spells
 *   like that, and a mind that never met one camped in a block and fired at
 *   nothing.
 * - **The drives** (the whole reward): hunt (time with the quarry in its
 *   eyes, rounds that strike it, and a bonus for bringing it down), survive (what the Veritech's fire
 *   takes off it, and going down), curiosity (city cells its feet reach for
 *   the first time this episode, and a little for the cells its eyes reach),
 *   and thrift (each round costs a little: its guns are not free, #697).
 *
 * Deterministic for a given net and scenario: a seeded generator, no clock.
 */
import { CAR_ALARM } from '../../src/core/audio/carAlarm';
import { STEP_MS } from '../../src/core/loop';
import type { Net } from '../../src/core/mind/net';
import {
	createBody,
	createScratch,
	decide,
	feetOf,
	move,
	onTarget,
	REGULT,
	underfoot,
	type Actor,
	type Look,
	type RegultBody,
	type Sound
} from '../../src/core/mind/regult';
import { clearLine, groundAt, thingsNear, type MindWorld } from '../../src/core/mind/world';
import { edgeKey } from '../../src/core/city/ways';

/** The drives' weights: the whole of what it is rewarded for. */
export const DRIVES = {
	/** A round that strikes the quarry, and bringing it down. */
	hit: 1,
	kill: 5,
	/** A health point (0-1) the Veritech's fire takes, and going down. */
	hurt: 3,
	death: 3,
	/** A decision with the quarry in its eyes: hunting starts with finding. */
	sight: 0.02,
	/**
	 * A city cell its eyes reach for the first time this episode. Small: turning
	 * on the spot sweeps new cells as well as walking does (#697).
	 */
	novel: 0.002,
	/** A city cell its feet reach for the first time this episode (#697): going somewhere new. */
	roam: 0.15,
	/**
	 * A round it fires, whatever it strikes (#697): a little, so it does not
	 * hold the trigger down all the while it has a cue. At 0.01 with no trigger
	 * discipline it learned never to fire.
	 */
	round: 0.002
} as const;

export const SIM = {
	seconds: 60,
	/** An episode with no one to find runs this long, seconds (#697). */
	absentSeconds: 120,
	/** With no one to find, the pilot hides indoors this far off, metres. */
	hideout: [900, 1800] as const,
	/** Car alarms carry this far, metres (core/audio/carAlarm fades to nothing at 600). */
	alarmReach: 450,
	/** The quarry starts this far off, metres. */
	spawn: [150, 600] as const,
	/** The curiosity grids, metres: what its eyes reach, and where its feet go. */
	cell: 40,
	walkCell: 80,
	pilot: { walk: 3.5, run: 7, sees: 220, hp: 12, fleeMs: 4000 },
	veritech: {
		walk: 9,
		sees: 400,
		hp: 40,
		/** Ms between its rounds, the chance one strikes, and what it takes off. */
		fireMs: 400,
		accuracy: 0.35,
		damage: 0.04,
		/** Its footfalls: ms apart and how far heard (core/guide/alert ALERT.hear.stride); its gun's. */
		strideMs: 900,
		strideReach: 260,
		gunReach: 700,
		/** Cars it passes within this, metres, it may crush, at this chance each. */
		crush: 9,
		crushChance: 0.5
	}
} as const;

/** The pilot on foot, the Veritech, or no one it can find: the pilot hidden indoors far off (#697). */
export type QuarryKind = 'pilot' | 'veritech' | 'absent';

export interface Scenario {
	readonly seed: number;
	readonly quarry: QuarryKind;
}

/** One decision's worth of what happened, for the captures. */
export interface Frame {
	readonly t: number;
	readonly body: RegultBody;
	readonly look: Look;
	readonly quarry: { x: number; z: number; kind: QuarryKind; sees: boolean };
	readonly alarms: readonly { x: number; z: number }[];
	readonly fired: boolean;
	readonly struck: boolean;
	readonly hurt: boolean;
}

export interface Episode {
	readonly fitness: number;
	readonly hits: number;
	readonly kills: number;
	readonly cells: number;
	/** Cells its feet reached (#697). */
	readonly walked: number;
	/** Decisions with the quarry in its eyes. */
	readonly sighted: number;
	readonly hurt: number;
	readonly died: boolean;
	readonly rounds: number;
	readonly jumps: number;
	readonly maxFeet: number;
	readonly frames?: readonly Frame[];
}

/** mulberry32 over a state number. */
export function generator(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface Mover {
	x: number;
	z: number;
	i: number;
	j: number;
	hp: number;
	fleeMs: number;
	clockMs: number;
	strideMs: number;
	firing: boolean;
}

const node = (w: MindWorld, i: number, j: number) => ({ x: w.xs[i]!, z: w.zs[j]! });

function neighbours(w: MindWorld, i: number, j: number): [number, number][] {
	const out: [number, number][] = [];
	if (i > 0) out.push([i - 1, j]);
	if (i < w.xs.length - 1) out.push([i + 1, j]);
	if (j > 0) out.push([i, j - 1]);
	if (j < w.zs.length - 1) out.push([i, j + 1]);
	// Never down a run a superblock built over (#664).
	return out.filter(([a, b]) => !w.closed.has(edgeKey(i, j, a, b)));
}

function placeQuarry(w: MindWorld, rnd: () => number, from: { x: number; z: number }): Mover {
	for (let tries = 0; ; tries++) {
		const i = 1 + Math.floor(rnd() * (w.xs.length - 2));
		const j = 1 + Math.floor(rnd() * (w.zs.length - 2));
		const p = node(w, i, j);
		const d = Math.hypot(p.x - from.x, p.z - from.z);
		// Never inside the hull (#672): no street out of there.
		if (!neighbours(w, i, j).length) continue;
		if ((d >= SIM.spawn[0] && d <= SIM.spawn[1]) || tries > 200) {
			const [ni, nj] = neighbours(w, i, j)[0]!;
			return { ...p, i: ni, j: nj, hp: 0, fleeMs: 0, clockMs: 0, strideMs: 0, firing: false };
		}
	}
}

/** The pilot hidden indoors (#697): a tall building's middle, `SIM.hideout` off `from`. */
function hideQuarry(w: MindWorld, rnd: () => number, from: { x: number; z: number }): Mover {
	const lots = w.solids.filter((s) => {
		if (s.y0 > 0 || s.y1 < 12 || s.x1 - s.x0 < 10 || s.z1 - s.z0 < 10) return false;
		const d = Math.hypot((s.x0 + s.x1) / 2 - from.x, (s.z0 + s.z1) / 2 - from.z);
		return d >= SIM.hideout[0] && d <= SIM.hideout[1];
	});
	const s = lots[Math.floor(rnd() * lots.length)];
	const x = s ? (s.x0 + s.x1) / 2 : from.x + SIM.hideout[0];
	const z = s ? (s.z0 + s.z1) / 2 : from.z;
	return { x, z, i: 0, j: 0, hp: 0, fleeMs: 0, clockMs: 0, strideMs: 0, firing: false };
}

/** One episode of `net` in `w`. `trace` keeps a frame a decision, for the captures. */
export function runEpisode(net: Net, w: MindWorld, sc: Scenario, trace = false): Episode {
	const rnd = generator(sc.seed);
	const scratch = createScratch();
	const kind = sc.quarry;
	const absent = kind === 'absent';
	const tune = absent ? SIM.pilot : SIM[kind];
	// The Regult on a street corner, facing anywhere.
	let si = 1 + Math.floor(rnd() * (w.xs.length - 2));
	let sj = 1 + Math.floor(rnd() * (w.zs.length - 2));
	// Not inside the hull (#672): the nearest corner a street leads out of.
	if (!neighbours(w, si, sj).length) {
		let bestD = Infinity;
		const [i0, j0] = [si, sj];
		for (let i = 1; i < w.xs.length - 1; i++)
			for (let j = 1; j < w.zs.length - 1; j++) {
				const d = Math.abs(i - i0) + Math.abs(j - j0);
				if (d < bestD && neighbours(w, i, j).length) [bestD, si, sj] = [d, i, j];
			}
	}
	const start = node(w, si, sj);
	let body = createBody(start.x, REGULT.stand, start.z, rnd() * Math.PI * 2);
	body = { ...body, grounded: true };
	let health = 1;
	const q = absent ? hideQuarry(w, rnd, start) : placeQuarry(w, rnd, start);
	q.hp = tune.hp;
	const alarms: { x: number; z: number; ms: number; id: number }[] = [];
	const rung = new Set<number>();
	const seenCells = new Set<number>();
	const walkCells = new Set<number>();
	let hits = 0;
	let kills = 0;
	let hurt = 0;
	let rounds = 0;
	let jumps = 0;
	let maxFeet = 0;
	let died = false;
	let novel = 0;
	let sighted = 0;
	const frames: Frame[] = [];
	const steps = Math.round(((absent ? SIM.absentSeconds : SIM.seconds) * 1000) / STEP_MS);
	let firedSince = false;
	let struckSince = false;
	let hurtSince = false;
	let wasThrusting = false;
	const ring = (id: number, x: number, z: number) => {
		if (rung.has(id)) return;
		rung.add(id);
		alarms.push({ x, z, ms: CAR_ALARM.runMs, id });
	};
	for (let s = 0; s < steps && !died; s++) {
		const quarryActor: Actor =
			kind !== 'veritech'
				? { x: q.x, y: 0, z: q.z, height: 1.8, radius: 1, category: 'pilot' }
				: { x: q.x, y: 0, z: q.z, height: 15, radius: 4, category: 'veritech' };
		// The quarry's sight of the Regult.
		const quarryEye = kind === 'veritech' ? 12 : 1.6;
		const gap = Math.hypot(body.x - q.x, body.z - q.z);
		const quarrySees =
			s % 6 === 0
				? gap < tune.sees && clearLine(w, q.x, quarryEye, q.z, body.x, body.y, body.z)
				: q.firing || q.fleeMs > 0;
		// Sounds this step: alarms, and the Veritech's footfalls and gun.
		const sounds: Sound[] = alarms.map((a) => ({
			x: a.x,
			y: 1,
			z: a.z,
			reach: SIM.alarmReach,
			kind: 'alarm' as const
		}));
		if (kind === 'veritech') {
			q.strideMs -= STEP_MS;
			if (q.strideMs <= 0 && !q.firing) {
				q.strideMs += SIM.veritech.strideMs;
				sounds.push({ x: q.x, y: 4, z: q.z, reach: SIM.veritech.strideReach, kind: 'player' });
			}
		}
		// The quarry moves.
		if (kind === 'pilot') {
			if (quarrySees) q.fleeMs = SIM.pilot.fleeMs;
			else q.fleeMs = Math.max(0, q.fleeMs - STEP_MS);
		}
		q.firing = kind === 'veritech' && quarrySees;
		const pace =
			kind === 'pilot'
				? q.fleeMs > 0
					? SIM.pilot.run
					: SIM.pilot.walk
				: q.firing
					? 0
					: SIM.veritech.walk;
		const goal = node(w, q.i, q.j);
		const toGoal = Math.hypot(goal.x - q.x, goal.z - q.z);
		if (absent) {
			// It stays put, indoors.
		} else if (toGoal < 1) {
			const options = neighbours(w, q.i, q.j);
			let pick = options[Math.floor(rnd() * options.length)]!;
			if (q.fleeMs > 0) {
				let far = -1;
				for (const o of options) {
					const p = node(w, o[0], o[1]);
					const d = Math.hypot(p.x - body.x, p.z - body.z);
					if (d > far) {
						far = d;
						pick = o;
					}
				}
			}
			[q.i, q.j] = pick;
		} else if (pace > 0) {
			const k = Math.min(1, (pace * STEP_MS) / 1000 / toGoal);
			q.x += (goal.x - q.x) * k;
			q.z += (goal.z - q.z) * k;
		}
		if (kind === 'veritech') {
			// It crushes the odd car it passes: an alarm.
			thingsNear(w, q.x, q.z, SIM.veritech.crush, (t) => {
				if (t.category !== 'car' || rung.has(t.id)) return;
				if (Math.abs(t.x - q.x) > SIM.veritech.crush || Math.abs(t.z - q.z) > SIM.veritech.crush)
					return;
				if (rnd() < SIM.veritech.crushChance) ring(t.id, t.x, t.z);
				else rung.add(t.id);
			});
			// It shoots back.
			if (q.firing) {
				q.clockMs -= STEP_MS;
				if (q.clockMs <= 0) {
					q.clockMs += SIM.veritech.fireMs;
					sounds.push({ x: q.x, y: 8, z: q.z, reach: SIM.veritech.gunReach, kind: 'player' });
					if (rnd() < SIM.veritech.accuracy) {
						health -= SIM.veritech.damage;
						hurt += SIM.veritech.damage;
						hurtSince = true;
						if (health <= 0) died = true;
					}
				}
			}
		}
		// The Regult's mind, at its own rate.
		if (body.decideMs <= 0) {
			const d = decide(body, net, w, [quarryActor], sounds, health, scratch);
			body = d.body;
			if (d.look.saw) sighted++;
			// Curiosity: the cells its eyes reach.
			for (const r of d.look.rays) {
				const reach = Math.min(
					r.distance,
					REGULT.sight + REGULT.sightPerMetre * Math.max(0, feetOf(body))
				);
				for (let f = 0; f <= reach; f += SIM.cell / 2) {
					const cx = Math.floor((body.x + Math.sin(r.angle) * f) / SIM.cell);
					const cz = Math.floor((body.z + Math.cos(r.angle) * f) / SIM.cell);
					const c = (cx + 1000) * 2000 + (cz + 1000);
					if (!seenCells.has(c)) {
						seenCells.add(c);
						novel++;
					}
				}
			}
			if (trace)
				frames.push({
					t: (s * STEP_MS) / 1000,
					body,
					look: d.look,
					quarry: { x: q.x, z: q.z, kind, sees: quarrySees },
					alarms: alarms.map((a) => ({ x: a.x, z: a.z })),
					fired: firedSince,
					struck: struckSince,
					hurt: hurtSince
				});
			firedSince = struckSince = hurtSince = false;
		}
		const thrusting = (body.motor[3] ?? 0) > 0 && body.fuel > 0;
		if (thrusting && !wasThrusting) jumps++;
		wasThrusting = thrusting;
		const moved = move(body, w, STEP_MS);
		body = moved.body;
		maxFeet = Math.max(maxFeet, feetOf(body) - groundAt(w, body.x, body.z, -1));
		walkCells.add(
			(Math.floor(body.x / SIM.walkCell) + 1000) * 2000 + (Math.floor(body.z / SIM.walkCell) + 1000)
		);
		if (moved.fired) {
			rounds++;
			firedSince = true;
			if (onTarget(body, w, quarryActor)) {
				hits++;
				struckSince = true;
				q.hp--;
				if (q.hp <= 0) {
					kills++;
					Object.assign(q, absent ? hideQuarry(w, rnd, body) : placeQuarry(w, rnd, body));
					q.hp = tune.hp;
				}
			}
		}
		underfoot(body, w, (t) => ring(t.id, t.x, t.z));
		for (let a = alarms.length - 1; a >= 0; a--) {
			alarms[a]!.ms -= STEP_MS;
			if (alarms[a]!.ms <= 0) alarms.splice(a, 1);
		}
	}
	const fitness =
		DRIVES.hit * hits +
		DRIVES.kill * kills -
		DRIVES.hurt * hurt -
		(died ? DRIVES.death : 0) +
		DRIVES.novel * novel +
		DRIVES.roam * walkCells.size -
		DRIVES.round * rounds +
		DRIVES.sight * sighted;
	return {
		fitness,
		hits,
		kills,
		cells: novel,
		walked: walkCells.size,
		sighted,
		hurt,
		died,
		rounds,
		jumps,
		maxFeet,
		...(trace ? { frames } : {})
	};
}
