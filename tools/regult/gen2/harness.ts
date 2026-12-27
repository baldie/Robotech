/**
 * Regult Gen 2 encounter harness (#2133). Headless fixed-tick Macross City
 * encounters for one grounded Regult that loses contact with the pilot:
 *
 * - family `W`: the pod watches the pilot enter a building (#2115);
 * - family `O`: the pilot slips round the building's corner (ordinary loss).
 *
 * Every encounter script shares one visible history; its hidden variants
 * (hide, re-emerge, slip out the back, circle round to ambush) diverge only
 * after the pod has lost sight. At each age-bucket edge the harness branches
 * the identical pod state into "keep searching" and "give up now", runs both
 * with the same follow-up controller for a fixed horizon, and records the
 * outcome. It never gives the policy the pilot's position: the policy sees
 * only `regult-gen2/obs-v1` (src/core/guide/regultGen2.ts).
 *
 *   npx tsx tools/regult/gen2/harness.ts collect --seeds 1-16 --out data.jsonl
 *   npx tsx tools/regult/gen2/harness.ts eval --seeds 13-16 --policy gen2=cand.json --out eval.jsonl
 *   npx tsx tools/regult/gen2/harness.ts report --in eval.jsonl
 *
 * `eval` also takes `--pilot-speed 2` (a hidden pilot twice as fast), `--only
 * rules,gen2` (which controllers) and `--jobs 8` (how many layouts at once).
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { CITY_BEHAVIOUR } from '../../../src/core/ai/behaviour';
import { macrossCity } from '../../../src/core/city/levels';
import { createHealth } from '../../../src/core/combat/damage';
import { asWalker, PODS } from '../../../src/core/foes/pods';
import { STEP_MS } from '../../../src/core/loop';
import { PILOT } from '../../../src/core/onfoot/pilot';
import type { Vec3 } from '../../../src/core/math';
import { lookRotation } from '../../../src/core/mission/sequencer';
import { cityWorld } from '../../../src/core/world/city';
import { cityRoam } from '../../../src/core/guide/cityRoam';
import type { Lead } from '../../../src/core/guide/lead';
import gen1 from '../../../src/core/guide/regultPolicy.json';
import type { Experiment, Policy } from '../../../src/core/guide/regultLab';
import {
	AGE_EDGES_MS,
	ageBucket,
	constantGen2,
	GEN2_SCHEMA,
	validGen2,
	type Gen2Policy
} from '../../../src/core/guide/regultGen2';
import {
	buildingsNear,
	roamWorld,
	sheltered,
	shelterOf,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamWorld
} from '../../../src/core/guide/roam';

export const HARNESS_VERSION = 'regult-gen2-harness/v1';
/** Fixed horizon after each decision, ms. */
export const HORIZON_MS = 25000;
/** The pilot jogs to cover in view and sprints once hidden (onfoot/pilot PILOT), m/s. */
const JOG = PILOT.jog;
const SPRINT = PILOT.sprint;
/** `--pilot-speed`: how much faster than the game's sprint the hidden pilot runs (#2763). 1 is the game. */
const pilotSpeed = Number(arg('pilot-speed') ?? 1);
/** An unseen pilot this close (flat m) to the pod lands an ambush. */
const AMBUSH_RANGE = 20;
/** Decision points: the first lost step, then each age-bucket edge. */
const DECISIONS_MS = [0, ...AGE_EDGES_MS];
const SPOT_MS = 1500;

type V2 = { x: number; z: number };
const flat = (a: V2, b: V2) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (x: number, z: number): Vec3 => ({ x, y: 1, z });

export interface Encounter {
	readonly seed: number;
	readonly building: number;
	readonly world: RoamWorld;
	readonly rules: RoamRules;
	readonly lead: Lead;
	readonly pts: Record<string, Vec3>;
}

function inAnyLot(world: RoamWorld, p: V2): boolean {
	return buildingsNear(world, p.x, p.z).some((k) => {
		const { lot } = world.buildings[k]!;
		return p.x > lot.x0 - 1 && p.x < lot.x1 + 1 && p.z > lot.z0 - 1 && p.z < lot.z1 + 1;
	});
}

/** Points that stay on open ground along a path. */
function open(world: RoamWorld, path: readonly Vec3[]): boolean {
	for (let k = 0; k + 1 < path.length; k++) {
		const a = path[k]!;
		const b = path[k + 1]!;
		const n = Math.ceil(flat(a, b) / 2);
		for (let i = 0; i <= n; i++) {
			const p = at(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n);
			if (sheltered(world, p) || inAnyLot(world, p)) return false;
			if (
				p.x < world.xs[0]! ||
				p.x > world.xs.at(-1)! ||
				p.z < world.zs[0]! ||
				p.z > world.zs.at(-1)!
			)
				return false;
		}
	}
	return true;
}

/** Encounter buildings for one city seed, at most `max`, spread apart. */
export function encounters(seed: number, max = 3): Encounter[] {
	const layout = macrossCity(seed);
	const world = roamWorld(layout, cityWorld(layout));
	const rules = cityRoam(world, CITY_BEHAVIOUR, '')!;
	const out: Encounter[] = [];
	for (let b = 0; b < world.buildings.length && out.length < max; b++) {
		const { lot } = world.buildings[b]!;
		const cx = (lot.x0 + lot.x1) / 2;
		const cz = (lot.z0 + lot.z1) / 2;
		if (lot.x1 - lot.x0 < 12 || lot.z1 - lot.z0 < 12) continue;
		const inside = at(cx, cz);
		if (shelterOf(world, inside) !== b) continue;
		const pts: Record<string, Vec3> = {
			inside,
			outside: at(cx, lot.z0 - 3),
			fr: at(lot.x1 + 4, lot.z0 - 3),
			side: at(lot.x1 + 4, cz),
			br: at(lot.x1 + 4, lot.z1 + 4),
			back: at(cx, lot.z1 + 3),
			bl: at(lot.x0 - 4, lot.z1 + 4),
			fl: at(lot.x0 - 4, lot.z0 - 3),
			far: at(lot.x1 + 4, lot.z1 + 60)
		};
		// On the street in front of the building, so it walks the grid from the start.
		const front = world.zs.filter((z) => z < lot.z0 - 8).at(-1);
		if (front === undefined || lot.z0 - front > 70) continue;
		const podStart: Vec3 = { x: cx, y: 13, z: front };
		if (sheltered(world, { x: podStart.x, y: 1, z: podStart.z })) continue;
		if (!open(world, [pts.outside!, pts.fr!, pts.side!, pts.br!, pts.far!])) continue;
		if (!open(world, [pts.back!, pts.bl!, pts.fl!])) continue;
		if (!open(world, [podStart, pts.outside!])) continue;
		if (out.some((e) => flat(e.pts.inside!, inside) < 150)) continue;
		// Placed as the game's pods are (foes/pods asWalker, foes/unstick.checks foeAt).
		const pod = asWalker(
			{
				travelled: 0,
				position: podStart,
				before: podStart,
				orientation: lookRotation({ x: 0, y: 0, z: 1 }),
				moving: true,
				health: createHealth('grunt'),
				role: 'tactical'
			},
			PODS
		);
		const lead = startRoam(
			{ ...pod, walker: { ...pod.walker!, grounded: true, ground: 0 } },
			rules
		);
		out.push({ seed, building: b, world, rules, lead, pts });
	}
	return out;
}

// ---- The pilot's scripts --------------------------------------------------

export type Family = 'W' | 'O';
export interface Variant {
	readonly name: string;
	/** Hidden: what the pilot does after hiding (ms after reaching cover). */
	readonly after: {
		readonly ms: number;
		readonly route: readonly string[];
		readonly hunt?: boolean;
	};
}
export const VARIANTS: Record<Family, readonly Variant[]> = {
	W: [
		{ name: 'hide', after: { ms: Infinity, route: [] } },
		{ name: 'reemerge5', after: { ms: 5000, route: ['outside'] } },
		{ name: 'reemerge12', after: { ms: 12000, route: ['outside'] } },
		{ name: 'slip2', after: { ms: 2000, route: ['back', 'br', 'far'] } },
		{ name: 'slip8', after: { ms: 8000, route: ['back', 'br', 'far'] } },
		{ name: 'ambush2', after: { ms: 2000, route: ['back', 'bl', 'fl'], hunt: true } },
		{ name: 'ambush8', after: { ms: 8000, route: ['back', 'bl', 'fl'], hunt: true } }
	],
	O: [
		{ name: 'lurk', after: { ms: Infinity, route: [] } },
		{ name: 'return5', after: { ms: 5000, route: ['fr', 'outside'] } },
		{ name: 'return12', after: { ms: 12000, route: ['fr', 'outside'] } },
		{ name: 'flee2', after: { ms: 2000, route: ['br', 'far'] } },
		{ name: 'flee8', after: { ms: 8000, route: ['br', 'far'] } },
		{ name: 'ambush2', after: { ms: 2000, route: ['br', 'back', 'bl', 'fl'], hunt: true } },
		{ name: 'ambush8', after: { ms: 8000, route: ['br', 'back', 'bl', 'fl'], hunt: true } }
	]
};
/** The visible part every variant of a family shares. */
const COVER: Record<Family, readonly string[]> = { W: ['inside'], O: ['fr', 'side'] };

export interface Pilot {
	readonly pos: Vec3;
	readonly route: readonly Vec3[];
	readonly hunting: boolean;
	/** Ms since it reached cover, or -1 before. */
	readonly hiddenMs: number;
	readonly diverged: boolean;
}

export function startPilot(e: Encounter, family: Family): Pilot {
	return {
		pos: e.pts.outside!,
		route: COVER[family].map((k) => e.pts[k]!),
		hunting: false,
		hiddenMs: -1,
		diverged: false
	};
}

/** The pod has lost the pilot: what the pilot can tell from hiding (its own cover, the pod's search). */
const podLost = (l: Lead) => !sees(l) && (!!l.roam?.buildingSearch || !!l.roam?.alert?.at);

export function stepPilot(p: Pilot, e: Encounter, v: Variant, t: number, lead: Lead): Pilot {
	if (t < SPOT_MS) return p;
	const pod = lead.position;
	let { pos, route, hiddenMs, diverged, hunting } = p;
	// The hidden clock starts in cover once the pod has lost it: variants share the visible history.
	if (route.length === 0 && hiddenMs < 0 && podLost(lead)) hiddenMs = 0;
	else if (hiddenMs >= 0) hiddenMs += STEP_MS;
	if (hiddenMs >= v.after.ms && !diverged) {
		diverged = true;
		route = v.after.route.map((k) => e.pts[k]!);
		hunting = !!v.after.hunt;
	}
	let left = ((diverged ? SPRINT * pilotSpeed : JOG) * STEP_MS) / 1000;
	while (left > 0) {
		const goal = route[0] ?? (hunting && route.length === 0 ? at(pod.x, pod.z) : null);
		if (!goal) break;
		const d = flat(pos, goal);
		if (route.length === 0 && d <= AMBUSH_RANGE * 0.5) break;
		if (d <= left) {
			pos = goal;
			left -= d;
			route = route.slice(1);
		} else {
			pos = at(pos.x + ((goal.x - pos.x) * left) / d, pos.z + ((goal.z - pos.z) * left) / d);
			left = 0;
		}
	}
	return { pos, route, hiddenMs, diverged, hunting };
}

// ---- Rollouts -------------------------------------------------------------

const labOf = (g: Gen2Policy | null, gen1On = true): Experiment | null =>
	gen1On ? { policy: gen1 as Policy, alarms: () => [], ...(g ? { gen2: g } : {}) } : null;

const sees = (l: Lead) => l.roam?.alert?.state === 'spotted' && !!l.roam.alert.sees;
const lostOf = (l: Lead) => l.roam?.trial?.lost ?? 0;

/** Everything the pod knows, for the identical-history check. Never the pilot's script. */
function podKey(l: Lead): string {
	return JSON.stringify([l.position, l.orientation, l.roam]);
}

interface Outcome {
	reacq: boolean;
	reacqMs: number;
	ambushed: boolean;
	searchMs: number;
	freeMs: number;
	stuckMs: number;
	legalSteps: number;
	gaveUpMs: number;
	/** The nearest a hunting pilot got to the pod before it was seen, flat m; -1 if it never hunted. */
	closestM: number;
}

function rollout(
	e: Encounter,
	v: Variant,
	lab: Experiment | null,
	lead0: Lead,
	pilot0: Pilot,
	t0: number,
	ms: number
): { out: Outcome; trace: Vec3[] } {
	const rules = { ...e.rules, lab };
	let lead = lead0;
	let pilot = pilot0;
	const out: Outcome = {
		reacq: false,
		reacqMs: -1,
		ambushed: false,
		searchMs: 0,
		freeMs: 0,
		stuckMs: 0,
		legalSteps: 0,
		gaveUpMs: -1,
		closestM: -1
	};
	const trace: Vec3[] = [];
	const steps = Math.round(ms / STEP_MS);
	for (let i = 0; i < steps; i++) {
		const t = t0 + i * STEP_MS;
		pilot = stepPilot(pilot, e, v, t, lead);
		const quarry: Quarry = { position: pilot.pos, afoot: true, forward: null };
		const before = lead.position;
		lead = stepRoam(lead, rules, quarry, STEP_MS).lead;
		if (i % 30 === 0) trace.push(lead.position);
		if (process.env.GEN2_DEBUG && i % 60 === 0)
			process.stderr.write(
				`${v.name} ${(t / 1000).toFixed(1)} pilot ${pilot.pos.x.toFixed(0)},${pilot.pos.z.toFixed(0)} h${Math.round(pilot.hiddenMs)} pod ${lead.position.x.toFixed(0)},${lead.position.z.toFixed(0)} ${lead.roam?.alert?.state} ${lead.roam?.alert?.sees}\n`
			);
		if (sees(lead)) {
			if (!out.reacq && !out.ambushed) {
				out.reacq = true;
				out.reacqMs = i * STEP_MS;
			}
			continue;
		}
		const lost = lostOf(lead) !== 0 || !!lead.roam?.buildingSearch || !!lead.roam?.alert?.at;
		if (lost) out.searchMs += STEP_MS;
		else out.freeMs += STEP_MS;
		if (lead.roam?.trial?.gaveUp && out.gaveUpMs < 0) out.gaveUpMs = i * STEP_MS;
		if (lostOf(lead) !== 0) out.legalSteps++;
		if (flat(before, lead.position) < 0.3 * (STEP_MS / 1000)) out.stuckMs += STEP_MS;
		if (!out.reacq && !out.ambushed && pilot.hunting) {
			const gap = flat(pilot.pos, lead.position);
			if (out.closestM < 0 || gap < out.closestM) out.closestM = gap;
			if (gap <= AMBUSH_RANGE) out.ambushed = true;
		}
	}
	return { out, trace };
}

/** The shared visible history: spotted, then lost. Returns null when the pod never lost the pilot as scripted. */
function prefix(
	e: Encounter,
	family: Family,
	v: Variant
): { snaps: { lead: Lead; pilot: Pilot; t: number; lostMs: number }[]; lossT: number } | null {
	const rules = { ...e.rules, lab: labOf(constantGen2('search')) };
	let lead = e.lead;
	let pilot = startPilot(e, family);
	const snaps: { lead: Lead; pilot: Pilot; t: number; lostMs: number }[] = [];
	let spotted = false;
	let lossT = -1;
	const limit = SPOT_MS + 60000 + AGE_EDGES_MS.at(-1)!;
	for (let t = 0; t < limit && snaps.length < DECISIONS_MS.length; t += STEP_MS) {
		// Snapshot before stepping, so a branch replays this step itself.
		if (lossT >= 0) {
			const lostMs = lead.roam?.trial?.lostMs ?? 0;
			const next = DECISIONS_MS[snaps.length]!;
			if (lostOf(lead) === 0) return snaps.length ? { snaps, lossT } : null;
			if (lostMs + STEP_MS > next) snaps.push({ lead, pilot, t, lostMs });
		}
		pilot = stepPilot(pilot, e, v, t, lead);
		lead = stepRoam(lead, rules, { position: pilot.pos, afoot: true, forward: null }, STEP_MS).lead;
		if (sees(lead)) {
			spotted = true;
			if (lossT >= 0) return snaps.length ? { snaps, lossT } : null;
		}
		if (spotted && lossT < 0 && lostOf(lead) !== 0 && t > SPOT_MS) lossT = t;
		const wantW = family === 'W';
		if (lossT >= 0 && snaps.length === 0 && wantW !== !!lead.roam?.buildingSearch) return null;
	}
	return snaps.length ? { snaps, lossT } : null;
}

export interface PairRow {
	harness: string;
	schema: string;
	seed: number;
	building: number;
	family: Family;
	script: string;
	variant: string;
	decisionMs: number;
	lost: number;
	age: number;
	podKey: string;
	search: Outcome;
	leave: Outcome;
}

function collectSeed(seed: number): PairRow[] {
	const rows: PairRow[] = [];
	for (const e of encounters(seed)) {
		for (const family of ['W', 'O'] as const) {
			for (const v of VARIANTS[family]) {
				const p = prefix(e, family, v);
				if (!p) continue;
				for (const s of p.snaps) {
					const run = (g: Gen2Policy) =>
						rollout(e, v, labOf(g), s.lead, s.pilot, s.t, HORIZON_MS).out;
					const trial = s.lead.roam?.trial;
					rows.push({
						harness: HARNESS_VERSION,
						schema: GEN2_SCHEMA,
						seed,
						building: e.building,
						family,
						script: `${seed}:${e.building}:${family}`,
						variant: v.name,
						decisionMs: DECISIONS_MS[p.snaps.indexOf(s)]!,
						lost: trial?.lost ?? 0,
						// What the policy sees on the branch's first step.
						age: ageBucket(s.lostMs + STEP_MS),
						podKey: hashKey(podKey(s.lead)),
						search: run(constantGen2('search')),
						leave: run(constantGen2('patrol'))
					});
				}
			}
		}
	}
	return rows;
}

function hashKey(s: string): string {
	let h1 = 0x811c9dc5;
	let h2 = 0x01000193;
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
		h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
	}
	return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

// ---- Closed-loop evaluation -----------------------------------------------

export interface EvalRow {
	harness: string;
	controller: string;
	seed: number;
	building: number;
	family: Family;
	script: string;
	variant: string;
	out: Outcome;
	/** Pod state at the first lost step: equal across variants of a script. */
	podKey: string;
}

type Controller = { name: string; lab: Experiment | null };

function evalSeed(seed: number, controllers: Controller[]): EvalRow[] {
	const rows: EvalRow[] = [];
	for (const e of encounters(seed)) {
		for (const family of ['W', 'O'] as const) {
			for (const v of VARIANTS[family]) {
				const p = prefix(e, family, v);
				if (!p) continue;
				const s = p.snaps[0]!;
				for (const c of controllers) {
					// The shared visible history ran under Gen 1; with rules the run starts at the encounter.
					const { out } =
						c.lab === null
							? rolloutFrom(e, family, v, null, s.t + HORIZON_MS + 15000)
							: rollout(e, v, c.lab, s.lead, s.pilot, s.t, HORIZON_MS + 15000);
					rows.push({
						harness: HARNESS_VERSION,
						controller: c.name,
						seed,
						building: e.building,
						family,
						script: `${seed}:${e.building}:${family}`,
						variant: v.name,
						out,
						podKey: hashKey(podKey(s.lead))
					});
				}
			}
		}
	}
	return rows;
}

/** A whole encounter from the start under one controller (the rules have no lab to share a prefix with). */
function rolloutFrom(e: Encounter, family: Family, v: Variant, lab: Experiment | null, ms: number) {
	const rules = { ...e.rules, lab };
	let lead = e.lead;
	let pilot = startPilot(e, family);
	let lossT = -1;
	let t = 0;
	for (; t < ms && lossT < 0; t += STEP_MS) {
		pilot = stepPilot(pilot, e, v, t, lead);
		lead = stepRoam(lead, rules, { position: pilot.pos, afoot: true, forward: null }, STEP_MS).lead;
		const lost = !!lead.roam?.buildingSearch || (!!lead.roam?.alert?.at && !sees(lead));
		if (t > SPOT_MS && lost) lossT = t;
	}
	return rollout(e, v, lab, lead, pilot, t, ms - t);
}

/** The comparison as a table (#2100): one line per family and controller. */
export function report(rows: readonly EvalRow[]): string {
	const groups = new Map<string, EvalRow[]>();
	for (const r of rows) {
		const key = `${r.family === 'W' ? 'witnessed entry' : 'ordinary loss'} | ${r.controller}`;
		groups.set(key, [...(groups.get(key) ?? []), r]);
	}
	const mean = (list: readonly EvalRow[], f: (r: EvalRow) => number) =>
		list.length ? list.reduce((sum, r) => sum + f(r), 0) / list.length : 0;
	const lines = [
		'| Loss | Controller | Runs | Re-found | Searching (s) | Stuck (s) | Unseen exits that worked | Gave up | Ambushed |',
		'|---|---|---|---|---|---|---|---|---|'
	];
	for (const [key, all] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
		const exits = all.filter((r) => /^(slip|flee)/.test(r.variant));
		const cells = [
			key,
			all.length,
			mean(all, (r) => Number(r.out.reacq)).toFixed(2),
			(mean(all, (r) => r.out.searchMs) / 1000).toFixed(1),
			(mean(all, (r) => r.out.stuckMs) / 1000).toFixed(1),
			mean(exits, (r) => Number(!r.out.reacq)).toFixed(2),
			mean(all, (r) => Number(r.out.gaveUpMs >= 0)).toFixed(2),
			all.filter((r) => r.out.ambushed).length
		];
		lines.push(`| ${cells.join(' | ')} |`);
	}
	return lines.join('\n');
}

/** What became of the runs whose pilot meant to ambush the pod (#2763), after a witnessed entry. */
export function ambushReport(rows: readonly EvalRow[]): string {
	const lines = [
		'| Controller | Tried | Landed | Pod saw the pilot first | Never got near | Closest, median (m) |',
		'|---|---|---|---|---|---|'
	];
	const tries = rows.filter((r) => r.family === 'W' && r.variant.startsWith('ambush'));
	for (const name of [...new Set(tries.map((r) => r.controller))].sort()) {
		const all = tries.filter((r) => r.controller === name);
		const landed = all.filter((r) => r.out.ambushed).length;
		const seen = all.filter((r) => !r.out.ambushed && r.out.reacq).length;
		const gaps = all.map((r) => r.out.closestM).filter((m) => m >= 0);
		gaps.sort((a, b) => a - b);
		const median = gaps.length ? gaps[gaps.length >> 1]!.toFixed(0) : '-';
		lines.push(
			`| ${name} | ${all.length} | ${landed} | ${seen} | ${all.length - landed - seen} | ${median} |`
		);
	}
	return lines.join('\n');
}

// ---- CLI ------------------------------------------------------------------

function seedsOf(spec: string): number[] {
	const out: number[] = [];
	for (const part of spec.split(',')) {
		const [a, b] = part.split('-').map(Number);
		for (let s = a!; s <= (b ?? a!); s++) out.push(s);
	}
	return out;
}

function arg(name: string): string | undefined {
	const i = process.argv.indexOf(`--${name}`);
	return i >= 0 ? process.argv[i + 1] : undefined;
}

function controllersOf(): Controller[] {
	const list: Controller[] = [
		{ name: 'rules', lab: null },
		{ name: 'gen1', lab: labOf(null) },
		{ name: 'always-search', lab: labOf(constantGen2('search')) },
		{ name: 'always-leave', lab: labOf(constantGen2('patrol')) }
	];
	for (let i = 0; i < process.argv.length; i++) {
		if (process.argv[i] !== '--policy') continue;
		const [name, path] = process.argv[i + 1]!.split('=');
		const policy = JSON.parse(readFileSync(path!, 'utf8'));
		if (!validGen2(policy)) throw new Error(`Invalid Gen 2 policy: ${path}`);
		list.push({ name: name!, lab: labOf(policy) });
	}
	const only = arg('only')?.split(',');
	const missing = only?.find((name) => !list.some((c) => c.name === name));
	if (missing) throw new Error(`--only names no controller: ${missing}`);
	return only ? list.filter((c) => only.includes(c.name)) : list;
}

async function fanOut(mode: string, seeds: number[], extra: string[]): Promise<string> {
	const self = fileURLToPath(import.meta.url);
	const jobs = Number(arg('jobs') ?? 16);
	const width = Math.max(1, Math.min(seeds.length, cpus().length - 4, jobs));
	const chunks: string[] = new Array(seeds.length).fill('');
	let next = 0;
	const work = async () => {
		while (next < seeds.length) {
			const k = next++;
			chunks[k] = await new Promise<string>((done, fail) => {
				const child = spawn(
					process.execPath,
					[...process.execArgv, self, mode, '--worker', String(seeds[k]), ...extra],
					{ stdio: ['ignore', 'pipe', 'inherit'] }
				);
				let text = '';
				child.stdout.on('data', (d) => (text += d));
				child.on('exit', (code) =>
					code === 0 ? done(text) : fail(new Error(`seed ${seeds[k]}: ${code}`))
				);
			});
			process.stderr.write(`seed ${seeds[k]} done\n`);
		}
	};
	await Promise.all(Array.from({ length: width }, work));
	return chunks.join('');
}

async function main() {
	const mode = process.argv[2];
	if (mode === 'report') {
		const path = arg('in');
		if (!path) throw new Error('--in required');
		const rows = readFileSync(path, 'utf8').split('\n').filter(Boolean);
		const parsed = rows.map((r) => JSON.parse(r) as EvalRow);
		process.stdout.write(`${report(parsed)}\n\n${ambushReport(parsed)}\n`);
		return;
	}
	if (mode !== 'collect' && mode !== 'eval')
		throw new Error('usage: harness.ts collect|eval|report ...');
	const worker = arg('worker');
	if (worker) {
		const rows =
			mode === 'collect' ? collectSeed(Number(worker)) : evalSeed(Number(worker), controllersOf());
		process.stdout.write(rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
		return;
	}
	const seeds = seedsOf(arg('seeds') ?? '1-4');
	const out = arg('out');
	if (!out) throw new Error('--out required');
	if (!(pilotSpeed > 0)) throw new Error('--pilot-speed must be above 0');
	const extra: string[] = ['--pilot-speed', String(pilotSpeed)];
	if (arg('only')) extra.push('--only', arg('only')!);
	for (let i = 0; i < process.argv.length; i++)
		if (process.argv[i] === '--policy') extra.push('--policy', process.argv[i + 1]!);
	const start = Date.now();
	const text = await fanOut(mode, seeds, extra);
	writeFileSync(out, text);
	process.stderr.write(
		`${text.split('\n').filter(Boolean).length} rows in ${((Date.now() - start) / 1000).toFixed(1)} s -> ${out}\n`
	);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main();
