/**
 * Regult Gen 3's fights (#2672): one walking Regult that has just spotted a
 * Veritech, in real Macross City streets, on the game's own 60 Hz mover, eyes
 * and guns (`stepRoam`).
 *
 * A site is a place for the pod and one for the machine, found by geometry in a
 * city seed: `edge`, in view from only part of the pod's street; `open`, down
 * its own street; `blocked`, a post between its guns and the machine, not its
 * eyes. A script is what the machine does. **Layouts and scripts are split into
 * training and held-out sets here, before any variation is drawn.** The
 * machine's script reads the clock and the pod's line of sight, and the pod is
 * never told any of it.
 */
import { CITY_BEHAVIOUR } from '../../../src/core/ai/behaviour';
import { macrossCity } from '../../../src/core/city/levels';
import type { Box } from '../../../src/core/collision/proxy';
import { shieldFraction } from '../../../src/core/collision/shield';
import { createHealth, isDown } from '../../../src/core/combat/damage';
import { armFoe, FOE_SHIELDS, shootShielded } from '../../../src/core/combat/foeShield';
import { stepBoss, type BossTuning } from '../../../src/core/foes/bossMoves';
import { asWalker, PODS } from '../../../src/core/foes/pods';
import { ALERT, createAlert, shotFrom } from '../../../src/core/guide/alert';
import { cityRoam } from '../../../src/core/guide/cityRoam';
import type { Lead } from '../../../src/core/guide/lead';
import type { Experiment } from '../../../src/core/guide/regultLab';
import {
	buildingsNear,
	inLine,
	nearestNode,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamTrace,
	type RoamWorld
} from '../../../src/core/guide/roam';
import { STEP_MS } from '../../../src/core/loop';
import type { Vec3 } from '../../../src/core/math';
import { lookRotation } from '../../../src/core/mission/sequencer';
import { cityWorld } from '../../../src/core/world/city';
import { LAYER } from '../../../src/core/world/layers';

/**
 * City seeds, split first. David's #2671 case (seed 342230) is in none of them.
 * The first pass (#2672) read 37 to 52, so the second (#2762) tests on 53 up.
 */
export const LAYOUTS = { train: [1, 28], val: [29, 36], test: [53, 84] } as const;
/** What the machine does, split first. */
export const SCRIPTS = {
	train: ['still', 'pace', 'peek', 'leave'],
	test: ['circle', 'doubleback', 'dash', 'snipe']
} as const;
export type Script = (typeof SCRIPTS)['train' | 'test'][number];
export const KINDS = ['edge', 'open', 'blocked'] as const;
export type Kind = (typeof KINDS)[number];

export type Flat = { readonly x: number; readonly z: number };
export const flat = (a: Flat, b: Flat) => Math.hypot(a.x - b.x, a.z - b.z);
const POD_Y = 13;
const MACHINE_Y = 11.37;

export function rng(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export interface Site {
	readonly id: string;
	readonly seed: number;
	readonly kind: Kind;
	readonly rules: RoamRules;
	readonly world: RoamWorld;
	readonly pod: Vec3;
	readonly target: Vec3;
	/** The machine's street, as a unit step along it, and the intersections at its ends. */
	readonly along: Flat;
	readonly ends: readonly [Flat, Flat];
}

/** One fight: a site, a script, and the variation drawn for it. */
export interface Encounter {
	readonly id: string;
	readonly site: Site;
	readonly script: Script;
	/** It shoots back when it has a line. */
	readonly armed: boolean;
	/** The pod hears it, as it does a machine on its legs. */
	readonly loud: boolean;
	/** The pod starts hurt, its shield down. */
	readonly weak: boolean;
	readonly salt: number;
}

const open = (w: RoamWorld, p: Flat) =>
	!buildingsNear(w, p.x, p.z).some((k) => {
		const { lot } = w.buildings[k]!;
		return p.x > lot.x0 - 2 && p.x < lot.x1 + 2 && p.z > lot.z0 - 2 && p.z < lot.z1 + 2;
	});
const machineAt = (p: Flat): Quarry => ({
	position: { x: p.x, y: MACHINE_Y, z: p.z },
	afoot: false,
	forward: null
});
/** Whether a pod standing at `p` has its guns on a machine at `q`. */
const line = (w: RoamWorld, p: Flat, q: Flat) =>
	inLine(w, { x: p.x, y: POD_Y - 1, z: p.z }, machineAt(q));

/** The sites of one city seed: `per` of each kind, found by a seeded search. */
export function sites(seed: number, per: Readonly<Record<Kind, number>>): Site[] {
	const layout = macrossCity(seed);
	const solid = cityWorld(layout);
	const world = roamWorld(layout, solid);
	const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
	const r = rng(seed ^ 0x2672);
	const out: Site[] = [];
	const need = { ...per };
	const pick = (n: number) => Math.floor(r() * n);
	for (let tries = 0; tries < 4000 && KINDS.some((k) => need[k] > 0); tries++) {
		// A run of street for each, and a place on it.
		const run = () => {
			const x = r() < 0.5;
			const i = x ? 1 + pick(world.xs.length - 3) : 1 + pick(world.xs.length - 2);
			const j = x ? 1 + pick(world.zs.length - 2) : 1 + pick(world.zs.length - 3);
			const a = { x: world.xs[i]!, z: world.zs[j]! };
			const b = x ? { x: world.xs[i + 1]!, z: a.z } : { x: a.x, z: world.zs[j + 1]! };
			return { a, b, x };
		};
		const on = (s: { a: Flat; b: Flat }, k: number) => ({
			x: s.a.x + (s.b.x - s.a.x) * k,
			z: s.a.z + (s.b.z - s.a.z) * k
		});
		const its = run();
		const target = on(its, 0.15 + 0.7 * r());
		const mine = r() < 0.35 ? its : run();
		const pod = on(mine, r());
		const far = flat(pod, target);
		if (far < 40 || far > 160 || !line(world, pod, target)) continue;
		if (![0, 0.25, 0.5, 0.75, 1].every((k) => open(world, on(its, k)) && open(world, on(mine, k))))
			continue;
		const views = Array.from({ length: 21 }, (_, k) => line(world, on(mine, k / 20), target));
		const share = views.filter(Boolean).length / views.length;
		let kind: Kind;
		if (mine === its) kind = share > 0.9 && need.open > 0 ? 'open' : 'blocked';
		else if (share < 0.7) kind = need.edge > 0 ? 'edge' : 'blocked';
		else continue;
		if (need[kind] <= 0 || out.some((s) => flat(s.pod, pod) < 60)) continue;
		let siteRules = rules;
		let siteWorld = world;
		if (kind === 'blocked') {
			const k = 20 / far;
			const post: Box = {
				center: { x: pod.x + (target.x - pod.x) * k, y: 8, z: pod.z + (target.z - pod.z) * k },
				half: { x: 1, y: 8, z: 1 },
				orientation: { x: 0, y: 0, z: 0, w: 1 }
			};
			siteWorld = roamWorld(layout, {
				...solid,
				boxes: [...solid.boxes, { box: post, layers: LAYER.CAR }]
			});
			siteRules = cityRoam(siteWorld, CITY_BEHAVIOUR, '')!;
		}
		need[kind]--;
		const span = flat(its.a, its.b);
		out.push({
			id: `${seed}:${kind}:${out.length}`,
			seed,
			kind,
			rules: siteRules,
			world: siteWorld,
			pod: { ...pod, y: POD_Y },
			target: { ...target, y: MACHINE_Y },
			along: { x: (its.b.x - its.a.x) / span, z: (its.b.z - its.a.z) / span },
			ends: [its.a, its.b]
		});
	}
	return out;
}

/**
 * Each site under each script, its variation drawn from the site and script
 * alone. Another `draw` is the same places and scripts with other luck.
 */
export function encounters(
	all: readonly Site[],
	scripts: readonly Script[],
	draw = 0
): Encounter[] {
	return all.flatMap((site, n) =>
		scripts.map((script, k) => {
			const r = rng(
				Math.imul(site.seed, 7919) ^ Math.imul(n + 1, 104729) ^ (k * 31 + 5 + draw * 1009)
			);
			return {
				id: `${site.id}:${script}${draw ? `#${draw}` : ''}`,
				site,
				script,
				armed: script === 'snipe' || r() < 0.5,
				loud: r() < 0.4,
				weak: r() < 0.25,
				salt: Math.floor(r() * 1e6)
			};
		})
	);
}

/** Where the machine is, ms into its script. */
export function machine(e: Encounter, ms: number): Flat {
	const { target: p, along: d, ends } = e.site;
	const s = ms / 1000;
	const go = (m: number) => ({ x: p.x + d.x * m, z: p.z + d.z * m });
	const hand = e.salt % 2 ? 1 : -1;
	// Along a route at `speed`, from its start, stopping at its end.
	const walk = (route: readonly Flat[], speed: number, t: number): Flat => {
		let left = speed * Math.max(0, t);
		for (let k = 0; k + 1 < route.length; k++) {
			const a = route[k]!;
			const b = route[k + 1]!;
			const l = flat(a, b);
			if (left <= l) {
				const f = l > 0 ? left / l : 0;
				return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
			}
			left -= l;
		}
		return route.at(-1)!;
	};
	const { xs, zs } = e.site.world;
	const end = ends[hand > 0 ? 1 : 0];
	// The intersection next to `end` on the cross street.
	const cross = (from: Flat, way: number): Flat => {
		if (d.x) {
			const j = zs.indexOf(from.z);
			return { x: from.x, z: zs[Math.max(0, Math.min(zs.length - 1, j + way))]! };
		}
		const i = xs.indexOf(from.x);
		return { x: xs[Math.max(0, Math.min(xs.length - 1, i + way))]!, z: from.z };
	};
	switch (e.script) {
		case 'still':
			return p;
		case 'pace':
			return go(hand * 14 * Math.sin((s * 2 * Math.PI) / (9 + (e.salt % 5))));
		case 'peek': {
			// Out for a few seconds, then thirty metres back along its street, and out again.
			const period = 8 + (e.salt % 4);
			const t = s % period;
			const out = period * 0.5;
			return go(
				hand *
					30 *
					(t < out
						? Math.max(0, 1 - t / 1.5) * (s >= period ? 1 : 0)
						: Math.min(1, (t - out) / 1.5))
			);
		}
		case 'leave':
			return walk([p, end, cross(end, hand)], 14, s - 4 - (e.salt % 6));
		case 'circle': {
			const other = ends[hand > 0 ? 0 : 1];
			const way = e.salt % 3 ? 1 : -1;
			return walk([p, end, cross(end, way), cross(other, way), other, p], 12, s - 2);
		}
		case 'doubleback': {
			const t = s - 5;
			const away = walk([p, end, cross(end, hand)], 15, t);
			return t < 9 ? away : walk([walk([p, end, cross(end, hand)], 15, 9), end, p], 15, t - 9);
		}
		case 'dash': {
			// Side to side at a run, stopping for uneven spells.
			const beat = 3 + (e.salt % 3);
			const k = Math.floor(s / beat);
			const spot = (n: number) => (n <= 0 ? 0 : (rng(e.salt + n * 977)() - 0.5) * 50);
			return go(spot(k) + (spot(k + 1) - spot(k)) * Math.min(1, (s - k * beat) / 1.8));
		}
		case 'snipe':
			return walk([p, end, cross(end, -hand)], 10, s - 12 - (e.salt % 5));
	}
}

/** The pod as its fight begins: standing, facing the machine, having just spotted it. */
export function podOf(e: Encounter): Lead {
	const { pod, target, rules, world } = e.site;
	const away = flat(pod, target);
	const bare = asWalker(
		{
			travelled: 0,
			position: pod,
			before: pod,
			orientation: lookRotation({
				x: (target.x - pod.x) / away,
				y: 0,
				z: (target.z - pod.z) / away
			}),
			moving: true,
			health: createHealth('grunt'),
			role: 'tactical'
		},
		PODS
	);
	const started = startRoam(
		{ ...bare, walker: { ...bare.walker!, grounded: true, ground: 0 } },
		rules,
		e.salt
	);
	let lead = armFoe(started, FOE_SHIELDS);
	if (e.weak)
		lead = {
			...shootShielded(lead, 5, 0.5, target, -1, FOE_SHIELDS.shield).foe
		};
	const node = nearestNode(world, pod);
	return {
		...lead,
		roam: {
			...lead.roam!,
			joined: true,
			node,
			alert: { ...createAlert(), state: 'spotted', at: target }
		}
	};
}

/** What a stretch of a fight came to. Read from the game's truth, for the score and the report only. */
export interface Outcome {
	ms: number;
	/** Ms to the first round with a clear line, fired while it saw the machine; -1 for none. */
	firstMs: number;
	/** Bursts opened that way, and shots fired with no sight or no line. */
	bursts: number;
	blindShots: number;
	/** Bursts from a side at least 25 degrees round from its last firing or failed look. */
	angles: number;
	looks: number;
	empty: number;
	/** ...of which followed another empty one from within 12 m of the same place. */
	repeats: number;
	/** Hits' worth it took. */
	damage: number;
	dead: boolean;
	/** Ms in the machine's line without having fired for 4 s. */
	exposedMs: number;
	/** Ms it stood out of sight of the machine, not hurt; and ms inside 30 m of it. */
	idleMs: number;
	nearMs: number;
	/** Ms it was asked to move and went nowhere, nothing overriding. */
	stuckMs: number;
	retreats: number;
	/** Retreats it came out of alive with half its shield or more. */
	recovered: number;
	/** It ended without the machine, which was still within 200 m. */
	lost: boolean;
	/** It began hurt; and how full its shield was at the end. */
	weak: boolean;
	shield: number;
}

/** A fight under way: plain data, so a branch is a copy. */
export interface Fight {
	readonly lead: Lead;
	readonly ms: number;
	/** Ms since it last fired with a clear line; the bearing of that, or of its last failed look. */
	readonly dryMs: number;
	readonly side: number | null;
	readonly look: { readonly fired: boolean; readonly on: boolean };
	readonly emptyAt: Flat | null;
	/** Ms the machine has had its line on the pod, and its shots so far. */
	readonly aimMs: number;
	readonly volleys: number;
}

export const begin = (e: Encounter): Fight => ({
	lead: podOf(e),
	ms: 0,
	dryMs: 0,
	side: null,
	look: { fired: false, on: true },
	emptyAt: null,
	aimMs: 0,
	volleys: 0
});

const shieldOf = (l: Lead, ms: number) =>
	l.shield ? shieldFraction(l.shield, ms, FOE_SHIELDS.shield) : 0;
const turned = (a: number, b: number) => {
	const d = Math.abs(a - b) % (2 * Math.PI);
	return d > Math.PI ? 2 * Math.PI - d : d;
};
const NEW_SIDE = (25 * Math.PI) / 180;

export interface Tick {
	readonly before: Fight;
	readonly after: Fight;
	readonly trace: RoamTrace;
	readonly sees: boolean;
	readonly legal: number;
}

/** Runs a fight on for `forMs`, from where it is. Same fight, same controller: same end. */
export function play(
	e: Encounter,
	start: Fight,
	lab: Experiment | null,
	forMs: number,
	{
		tick,
		quarryAt = (ms) => machine(e, ms),
		silent = false,
		nose = null,
		moves = null
	}: {
		tick?: (t: Tick) => void;
		quarryAt?: (ms: number) => Flat;
		silent?: boolean;
		/** Which way the machine points; null, it aims at nothing. */
		nose?: Quarry['forward'];
		/** A boss's own moves (core/foes/bossMoves), after her roam as in the game; null, her roam alone. */
		moves?: BossTuning | null;
	} = {}
): { fight: Fight; out: Outcome } {
	const { world } = e.site;
	let trace!: RoamTrace;
	const rules: RoamRules = { ...e.site.rules, lab, observe: (_, t) => (trace = t) };
	const out: Outcome = {
		ms: 0,
		firstMs: -1,
		bursts: 0,
		blindShots: 0,
		angles: 0,
		looks: 0,
		empty: 0,
		repeats: 0,
		damage: 0,
		dead: false,
		exposedMs: 0,
		idleMs: 0,
		nearMs: 0,
		stuckMs: 0,
		retreats: 0,
		recovered: 0,
		lost: false,
		weak: shieldOf(start.lead, start.ms) < 0.3,
		shield: 0
	};
	let f = start;
	const steps = Math.round(forMs / STEP_MS);
	for (let k = 0; k < steps; k++) {
		const ms = f.ms + STEP_MS;
		const p = quarryAt(ms);
		const was = quarryAt(f.ms);
		const moving = flat(p, was) > 0.02;
		const quarry: Quarry = {
			...machineAt(p),
			forward: nose,
			...(e.loud && !silent
				? {
						noise: [
							{
								at: machineAt(p).position,
								reach: moving ? ALERT.hear.stride : ALERT.hear.stand
							}
						]
					}
				: {})
		};
		const roamed = stepRoam(f.lead, rules, quarry, STEP_MS);
		const step =
			moves && f.lead.role === 'boss'
				? stepBoss(f.lead, roamed, quarry, world, moves, STEP_MS)
				: roamed;
		let lead = step.lead;
		const sees = !!lead.roam!.alert?.sees;
		let { side, emptyAt, aimMs, volleys, look } = f;
		let dryMs = f.dryMs + STEP_MS;
		const bearing = Math.atan2(lead.position.x - p.x, lead.position.z - p.z);
		const legal = step.shots.filter((s) => sees && inLine(world, s.from, quarry)).length;
		out.blindShots += step.shots.length - legal;
		if (sees && !look.on) look = { on: true, fired: false };
		if (legal) {
			if (out.firstMs < 0) out.firstMs = k * STEP_MS;
			if (step.shots.some((s) => s.opens)) {
				out.bursts++;
				if (side !== null && turned(bearing, side) >= NEW_SIDE) out.angles++;
				side = bearing;
			}
			look = { on: true, fired: true };
			dryMs = 0;
		}
		if (!sees && look.on) {
			out.looks++;
			if (!look.fired) {
				out.empty++;
				if (emptyAt && flat(emptyAt, lead.position) < 12) out.repeats++;
				emptyAt = { x: lead.position.x, z: lead.position.z };
				side = bearing;
			}
			look = { on: false, fired: false };
		}
		// The machine's side of it: a second to lay its guns, then a volley a second, half of them home.
		const its = inLine(world, machineAt(p).position, {
			position: lead.position,
			afoot: false,
			forward: null
		});
		aimMs = its ? aimMs + STEP_MS : 0;
		if (its && dryMs > 4000) out.exposedMs += STEP_MS;
		if (e.armed && aimMs >= 1000) {
			aimMs -= 1000;
			volleys++;
			if (rng(e.salt ^ Math.imul(volleys, 2654435761))() < 0.5) {
				lead = shootShielded(lead, 1, 0.5, machineAt(p).position, ms, FOE_SHIELDS.shield).foe;
				lead = {
					...lead,
					roam: { ...lead.roam!, alert: shotFrom(lead.roam!.alert!, machineAt(p).position) }
				};
				out.damage += 0.5;
			}
		}
		const speed = flat(lead.position, f.lead.position) / (STEP_MS / 1000);
		const hurt = shieldOf(lead, ms) < 0.3;
		if (!sees && speed < 1 && !hurt) out.idleMs += STEP_MS;
		if (flat(lead.position, p) < 30) out.nearMs += STEP_MS;
		const asked = trace.duel ? trace.duel.selected !== 'hold' && !trace.duel.override : !sees;
		if (asked && speed < 0.3) out.stuckMs += STEP_MS;
		const phase = (l: Lead) => l.roam?.retreat?.phase ?? 'none';
		if (phase(f.lead) === 'none' && phase(lead) !== 'none') out.retreats++;
		if (phase(f.lead) !== 'none' && phase(lead) === 'none' && shieldOf(lead, ms) >= 0.5)
			out.recovered++;
		const after: Fight = { lead, ms, dryMs, side, look, emptyAt, aimMs, volleys };
		tick?.({ before: f, after, trace, sees, legal });
		f = after;
		out.ms += STEP_MS;
		if (isDown(lead.health)) {
			out.dead = true;
			break;
		}
	}
	out.lost =
		!out.dead &&
		f.lead.roam!.alert?.state !== 'spotted' &&
		flat(f.lead.position, quarryAt(f.ms)) < 200;
	out.shield = shieldOf(f.lead, f.ms);
	return { fight: f, out };
}

/** The window every stretch is scored over, ms. */
export const HORIZON_MS = 14000;

/**
 * What a stretch was worth (fixed before any training): a shot it could take,
 * sooner; a few bursts, not a stream of them; bursts from new sides; getting its
 * shield back when hurt. Against looks that came to nothing, hits, dying,
 * standing in the open to no purpose, freezing out of sight, walking into the
 * machine and losing a machine still close by.
 */
export function score(o: Outcome): number {
	return (
		(o.firstMs >= 0 ? Math.exp(-o.firstMs / 6000) : 0) +
		0.3 * Math.min(4, o.bursts) +
		0.5 * Math.min(2, o.angles) +
		(o.weak && !o.dead ? 0.6 * o.shield : 0) -
		0.4 * o.empty -
		0.5 * o.damage -
		(o.dead ? 2 : 0) -
		0.03 * (o.exposedMs / 1000) -
		0.05 * (o.idleMs / 1000) -
		0.05 * (o.nearMs / 1000) -
		(o.lost ? 0.5 : 0)
	);
}
