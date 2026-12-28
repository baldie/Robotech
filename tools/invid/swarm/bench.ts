/**
 * Invid swarm local-awareness runtime benchmark (#3508).
 *
 * Tools-only command on the real Earth runner (./runner, `stepRun` at 60 Hz) following
 * Mach's conventions (.claude/agents/mach.md, docs/direction/mach-playbook.md):
 *
 * - Matched `shipped`, `A`, and `B` across 1, 3, 5, 10, 16 (live cap), and 20, 50 (stress probes)
 *   ordinary Scouts in sparse streets and a tightly packed choke, with movement, busy sensors,
 *   and Protoculture pulse both OFF and ON.
 * - Warm-up, repeated trials, alternating arm order, and explicit spread/uncertainty.
 * - Unprofiled timing + heap pass paired with a separate instrumented counter pass, asserting
 *   identical simulation digests (`digest` and `final`) across repeats and profiling modes.
 * - Zero gameplay changes, zero production cap changes, and zero wall-time CI assertions.
 *
 *   npm run swarm:bench
 *   node --expose-gc --import tsx tools/invid/swarm/bench.ts --quick
 *   node --expose-gc --import tsx tools/invid/swarm/bench.ts --sizes 1,5,16,50 --repeats 5 --json test-results/swarm-bench.json
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname } from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { BUNCH_MOST } from '../../../src/core/earth/bunchPose';
import { choose, REFERENCE } from '../../../src/core/earth/instincts';
import { NEIGHBORS, neighborView, NO_NEIGHBORS } from '../../../src/core/earth/neighbors';
import type { Spot } from '../../../src/core/earth/openGround';
import {
	createSwarmProfile,
	MINDS,
	type Mind,
	type SwarmProfile
} from '../../../src/core/earth/swarm';
import { STEP_MS } from '../../../src/core/loop';
import { stepRun, type Run } from '../../../src/core/run';
import { faultsOf, isStress, SIZES, type Beat, type Pose, type SwarmCase } from './cases';
import { casesOf, seedsOf } from './protocol';
import { beginRun, handsAt, mindedRules, rulesFor } from './runner';
import { apart, cm, crowd, toward, type Town } from './scenarios.ground';
import { groundOf, siteFor } from './scenarios';
import { THROW } from './scenarios.sites';

export const FRAME_BUDGET_MS = 1000 / 60; // 16.6667 ms at 60 FPS
export const MACH_CRITICAL_MS = FRAME_BUDGET_MS * 0.8; // 13.3333 ms (20% headroom)
export const TARGET_DELTA_P95_MS = 1.0; // Provisional incremental sim p95 target at live cap (16)
export const LIVE_CAP = BUNCH_MOST; // 16

export const WORKLOADS = ['sparse-quiet', 'sparse-pulse', 'choke-quiet', 'choke-pulse'] as const;
export type WorkloadName = (typeof WORKLOADS)[number];

/** Balanced arm orders rotated across repeats so thermal drift or GC never biases one arm. */
export const ARM_ORDERS: readonly (readonly Mind[])[] = [
	['shipped', 'A', 'B'],
	['B', 'A', 'shipped'],
	['A', 'B', 'shipped'],
	['shipped', 'B', 'A'],
	['B', 'shipped', 'A'],
	['A', 'shipped', 'B']
];

export interface MachineInfo {
	readonly platform: string;
	readonly release: string;
	readonly arch: string;
	readonly cpuModel: string;
	readonly logicalCores: number;
	readonly totalMemGB: number;
	readonly node: string;
	readonly runtime: string;
	readonly gcExposed: boolean;
}

export interface RevisionInfo {
	readonly sha: string;
	readonly dirty: boolean;
}

export interface Quantiles {
	readonly p50: number;
	readonly p95: number;
	readonly p99: number;
	readonly mean: number;
	readonly max: number;
}

export interface SpreadValue {
	readonly median: number;
	readonly min: number;
	readonly max: number;
	readonly halfSpread: number;
}

export interface HeapMetrics {
	readonly available: boolean;
	/** Retained heap delta (end - start) after forced GC, KB. */
	readonly retainedEndKB: SpreadValue | null;
	/** Retained heap delta in the second half (end - mid) after forced GC, KB: isolates sustained growth from warm-up/one-shot caches. */
	readonly sustainedSecondHalfKB: SpreadValue | null;
	/** Uncollected allocation rate across the run before final GC, KB/tick. */
	readonly allocPerTickKB: SpreadValue | null;
}

export interface SerializedStateMetrics {
	readonly runStartBytes: number;
	readonly runEndBytes: number;
	readonly scoutsStartBytes: number;
	readonly scoutsEndBytes: number;
	readonly runKeys: readonly string[];
	readonly scoutKeys: readonly string[];
}

export interface ActivityMetrics {
	/** Average Scouts with player spotted & in sight per tick. */
	readonly avgSpotted: number;
	/** Average Scouts actively moving (moved > 0.01 m) per tick. */
	readonly avgMoving: number;
	/** Ticks where at least one cracked Protoculture cell was actively calling. */
	readonly pulseCallingTicks: number;
	/** Total metres walked/flown by all Scouts. */
	readonly totalMetres: number;
}

export interface ArmResult {
	readonly mind: Mind;
	readonly p50Ms: SpreadValue;
	readonly p95Ms: SpreadValue;
	readonly p99Ms: SpreadValue;
	readonly meanMs: SpreadValue;
	readonly maxMs: SpreadValue;
	readonly pctOfFrameP50: number;
	readonly pctOfFrameP95: number;
	readonly profile: SwarmProfile;
	readonly heap: HeapMetrics;
	readonly serialized: SerializedStateMetrics;
	readonly activity: ActivityMetrics;
	readonly digest: string;
	readonly final: string;
	readonly deterministic: boolean;
	readonly profilingInvariant: boolean;
	readonly repeatTicksMs: readonly Quantiles[];
}

export interface PairedDelta {
	readonly p50Ms: SpreadValue;
	readonly p95Ms: SpreadValue;
	readonly p99Ms: SpreadValue;
	readonly addedRunKeys: readonly string[];
	readonly addedScoutKeys: readonly string[];
	readonly runEndBytesDelta: number;
	readonly scoutsEndBytesDelta: number;
}

export interface CellResult {
	readonly workload: WorkloadName;
	readonly layout: 'sparse' | 'choke';
	readonly pulse: 'off' | 'on';
	readonly scouts: number;
	readonly tier: 'live' | 'stress';
	readonly ticks: number;
	readonly repeats: number;
	readonly arms: Readonly<Record<Mind, ArmResult>>;
	readonly deltas: {
		readonly aMinusShipped: PairedDelta;
		readonly bMinusShipped: PairedDelta;
		readonly bMinusA: PairedDelta;
	};
}

export interface SaturatedRow {
	readonly scouts: number;
	readonly tier: 'live' | 'stress';
	readonly aMs: SpreadValue;
	readonly bMs: SpreadValue;
	readonly deltaBMinusAMs: SpreadValue;
	readonly checksPerTick: number;
	readonly raysPerTick: number;
	readonly seenPerTick: number;
}

export interface BenchReport {
	readonly schema: 'invid-swarm-bench';
	readonly version: 1;
	readonly measuredAt: string;
	readonly machine: MachineInfo;
	readonly revision: RevisionInfo;
	readonly config: {
		readonly townName: string;
		readonly townSeed: number;
		readonly sizes: readonly number[];
		readonly workloads: readonly WorkloadName[];
		readonly ticks: number;
		readonly warmup: number;
		readonly repeats: number;
		readonly liveCap: number;
		readonly frameBudgetMs: number;
		readonly machCriticalMs: number;
		readonly targetDeltaP95Ms: number;
	};
	readonly disabledPathClean: boolean;
	readonly allDeterministic: boolean;
	readonly allProfilingInvariant: boolean;
	readonly cells: readonly CellResult[];
	readonly saturated: readonly SaturatedRow[];
	readonly replay: string;
}

// ---- Math helpers ----

export function quantile(sorted: readonly number[], p: number): number {
	if (!sorted.length) return 0;
	const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
	return sorted[idx]!;
}

export function quantilesOf(values: readonly number[]): Quantiles {
	const sorted = [...values].sort((a, b) => a - b);
	const mean = sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : 0;
	return {
		p50: quantile(sorted, 0.5),
		p95: quantile(sorted, 0.95),
		p99: quantile(sorted, 0.99),
		mean,
		max: sorted.at(-1) ?? 0
	};
}

export function spreadOf(values: readonly number[]): SpreadValue {
	if (!values.length) return { median: 0, min: 0, max: 0, halfSpread: 0 };
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	const median = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
	const min = sorted[0]!;
	const max = sorted.at(-1)!;
	return { median, min, max, halfSpread: (max - min) / 2 };
}

export function armOrderFor(repeatIndex: number): readonly Mind[] {
	return ARM_ORDERS[repeatIndex % ARM_ORDERS.length]!;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r1 = (v: number) => Math.round(v * 10) / 10;

// ---- Real Earth town layouts (sparse streets vs tightly packed choke, up to 50 ordinary Scouts) ----

export interface BenchLayouts {
	readonly townName: string;
	readonly townSeed: number;
	readonly town: Town;
	readonly sparse: {
		readonly player: SwarmCase['player'];
		readonly starts: readonly Pose[];
		readonly proof: { readonly minSpacingM: number; readonly maxDistM: number };
	};
	readonly choke: {
		readonly player: SwarmCase['player'];
		readonly starts: readonly Pose[];
		readonly proof: { readonly gapWideM: number; readonly maxRadiusFromAnchorM: number };
	};
}

const MAX_SCOUTS = 50;

/**
 * Finds deterministic, valid Earth layouts for up to 50 ordinary Scouts on a development town:
 * - `sparse`: spread across streets at wide spacing (>= 10 m) around a moving player so neighbor
 *   density stays low while sensors, movement, and pulse remain active.
 * - `choke`: anchored on the town's real `choke` site (first 16 starts from `scenarios.sites`),
 *   extended to 50 tightly packed starts (4 m grid) on the approach side of the choke.
 */
export function buildLayouts(townName = 'development-01'): BenchLayouts {
	const devSeeds = seedsOf('development', { purpose: 'course' });
	const townSeed = devSeeds.get(townName);
	if (townSeed === undefined) throw new Error(`Unknown development town: ${townName}`);
	const g = groundOf(townSeed);

	// 1. Tightly packed choke: start from the real protocol choke site, pack remaining up to 50 tightly on approach side.
	const chokeCase = casesOf('development', [townName], [{ total: LIVE_CAP, leaders: 0 }]).find(
		(c) => c.kind === 'choke'
	);
	if (!chokeCase) throw new Error(`${townName}: no choke case`);
	const chokeSite = siteFor(chokeCase, 'main', g).site;
	if (!chokeSite) throw new Error(`${townName}: no choke site on ground`);
	const anchor = chokeSite.starts[0]!;
	const chokeExtra = crowd(
		g.town,
		anchor,
		{ near: 4, far: 45, most: 120 },
		(o) => chokeSite.starts.every((s) => apart(s, o) >= 3.8) && apart(o, chokeSite.player) >= 15
	);
	const chokeStarts: Pose[] = [
		...chokeSite.starts.map((s) => ({ role: 'scout' as const, ...s })),
		...chokeExtra.map((o) => ({
			role: 'scout' as const,
			...o,
			heading: cm(toward(o, chokeSite.player))
		}))
	].slice(0, MAX_SCOUTS);
	if (chokeStarts.length < MAX_SCOUTS)
		throw new Error(`${townName}: choke only fit ${chokeStarts.length} of ${MAX_SCOUTS} Scouts`);

	// 2. Sparse streets: anchor on the real decoy street site (clear throw lane & jog lane),
	//    then pick 50 Scouts spaced >= 10 m apart across the surrounding streets (within 22..135 m).
	const decoyCase = casesOf('development', [townName], [{ total: LIVE_CAP, leaders: 0 }]).find(
		(c) => c.kind === 'decoy'
	);
	if (!decoyCase) throw new Error(`${townName}: no decoy case`);
	const decoySite = siteFor(decoyCase, 'main', g).site;
	if (!decoySite) throw new Error(`${townName}: no decoy site on ground`);
	const q = decoySite.player;
	const candidates = crowd(g.town, q, { near: 24, far: 140, most: 600 }, () => true);
	// Prefer candidates in sight first so early Scouts immediately have busy eyes, then wider streets.
	const inSight = candidates.filter((o) => g.town.spies(o, q));
	const rest = candidates.filter((o) => !g.town.spies(o, q));
	const sparseSpots: Spot[] = [];
	const tryAdd = (pool: readonly Spot[], minSpacing: number) => {
		for (const o of pool) {
			if (sparseSpots.length >= MAX_SCOUTS) break;
			if (sparseSpots.every((kept) => apart(kept, o) >= minSpacing)) sparseSpots.push(o);
		}
	};
	tryAdd(inSight, 11);
	tryAdd(rest, 11);
	if (sparseSpots.length < MAX_SCOUTS) tryAdd(candidates, 8);
	if (sparseSpots.length < MAX_SCOUTS)
		throw new Error(`${townName}: sparse streets only fit ${sparseSpots.length} of ${MAX_SCOUTS}`);
	const sparseStarts: Pose[] = sparseSpots.map((o) => ({
		role: 'scout' as const,
		...o,
		heading: cm(toward(o, q))
	}));

	let minSparse = Infinity;
	for (let i = 0; i < sparseStarts.length; i++)
		for (let j = i + 1; j < sparseStarts.length; j++)
			minSparse = Math.min(minSparse, apart(sparseStarts[i]!, sparseStarts[j]!));

	return {
		townName,
		townSeed,
		town: g.town,
		sparse: {
			player: { x: q.x, z: q.z, yaw: q.yaw },
			starts: sparseStarts,
			proof: {
				minSpacingM: r2(minSparse),
				maxDistM: r1(Math.max(...sparseStarts.map((o) => apart(o, q))))
			}
		},
		choke: {
			player: { x: chokeSite.player.x, z: chokeSite.player.z, yaw: chokeSite.player.yaw },
			starts: chokeStarts,
			proof: {
				gapWideM: chokeSite.proof['wide'] ?? 0,
				maxRadiusFromAnchorM: r1(Math.max(...chokeStarts.map((o) => apart(o, anchor))))
			}
		}
	};
}

/**
 * Player script for the benchmark workloads:
 * - When `pulse === 'on'`: tilts up and throws a cracked Protoculture canister at ticks 0..60
 *   (identical to `scenarios.sites.ts` decoy throw), so the calling cell triggers `picks.stays`
 *   while Scouts see the moving player >12 m away.
 * - Both pulse ON and pulse OFF include sustained movement (turns + jogging/strafing) so
 *   sensors, pathing, separation, and searching stay busy.
 */
function scriptFor(layout: 'sparse' | 'choke', pulse: 'off' | 'on', ticks: number): Beat[] {
	const beats: Beat[] = [];
	if (pulse === 'on') {
		beats.push(
			{ from: 0, ticks: 20, foot: { tilt: THROW.pitch / 20 } },
			{ from: 30, ticks: 1, press: ['exit'] },
			{ from: 31, ticks: 30, hold: true }
		);
	}
	if (layout === 'sparse') {
		// Turn around and jog away, then weave/strafe to stay >12 m off and exercise sight + search.
		beats.push({ from: 65, ticks: 30, foot: { turn: Math.PI / 30 } });
		for (let t = 95; t < ticks; t += 120) {
			beats.push({ from: t, ticks: Math.min(60, ticks - t), foot: { forward: 1 } });
			if (t + 60 < ticks)
				beats.push({
					from: t + 60,
					ticks: Math.min(60, ticks - (t + 60)),
					foot: { forward: 1, right: (t / 120) % 2 === 0 ? 1 : -1 }
				});
		}
	} else {
		// Choke: keep facing the choke while strafing & backing up so Scouts funnel through >12 m off.
		const start = pulse === 'on' ? 65 : 10;
		for (let t = start; t < ticks; t += 90) {
			const dir = Math.floor((t - start) / 90) % 2 === 0 ? 1 : -1;
			beats.push({
				from: t,
				ticks: Math.min(45, ticks - t),
				foot: { right: dir, forward: t < start + 180 ? -1 : 0 }
			});
			if (t + 45 < ticks)
				beats.push({
					from: t + 45,
					ticks: Math.min(45, ticks - (t + 45)),
					foot: { right: -dir }
				});
		}
	}
	return beats;
}

/** Builds a valid, deterministic `SwarmCase` for one `(workload, scouts, mind)` cell. */
export function buildBenchCase(
	layouts: BenchLayouts,
	workload: WorkloadName,
	scouts: number,
	mind: Mind,
	ticks: number
): SwarmCase {
	const layout: 'sparse' | 'choke' = workload.startsWith('sparse') ? 'sparse' : 'choke';
	const pulse: 'off' | 'on' = workload.endsWith('pulse') ? 'on' : 'off';
	const base = layout === 'sparse' ? layouts.sparse : layouts.choke;
	const invid = base.starts.slice(0, scouts);
	if (invid.length !== scouts)
		throw new Error(`${workload}: asked for ${scouts} Scouts, only ${invid.length} available`);
	return {
		id: `bench/${workload}/n${scouts}/${mind}/${ticks}t`,
		scenario: workload,
		town: layouts.townSeed,
		words: '',
		rng: 1,
		mind,
		...(mind === 'shipped' ? {} : { orders: 'muted' as const }),
		death: false,
		scouts,
		soldiers: 0,
		horizon: ticks,
		player: { ...base.player, ...(pulse === 'on' ? { cells: 1 } : {}) },
		invid,
		script: scriptFor(layout, pulse, ticks)
	};
}

// ---- Single-run execution ----

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

interface SingleRunOutcome {
	readonly quantiles: Quantiles;
	readonly digest: string;
	readonly final: string;
	readonly heapRetainedEndKB: number | null;
	readonly heapSustainedSecondHalfKB: number | null;
	readonly heapAllocPerTickKB: number | null;
	readonly serialized: SerializedStateMetrics;
	readonly activity: ActivityMetrics;
}

function runTimedPass(c: SwarmCase): SingleRunOutcome {
	const wrong = faultsOf(c);
	if (wrong.length) throw new Error(`${c.id}: ${wrong.join('; ')}`);
	const rules = mindedRules(c, false);
	let run = beginRun(c, rules);

	const startJson = JSON.stringify(run);
	const scoutsStartJson = JSON.stringify(run.scouts ?? []);
	const runKeys = Object.keys(run).sort();
	const scoutKeys = run.scouts?.[0] ? Object.keys(run.scouts[0]).sort() : [];

	const gc = (globalThis as { gc?: () => void }).gc;
	const collect = () => {
		gc?.();
		gc?.();
	};
	let heapStart = 0;
	let heapMid = 0;
	let heapBeforeFinalGc = 0;
	let heapEnd = 0;
	const midTick = Math.floor(c.horizon / 2);
	if (gc) {
		collect();
		heapStart = process.memoryUsage().heapUsed;
	}

	const times: number[] = new Array<number>(c.horizon);
	const hash = createHash('sha256');
	let spottedSum = 0;
	let movingSum = 0;
	let pulseCallingTicks = 0;
	let totalMetres = 0;

	for (let t = 0; t < c.horizon; t++) {
		const was = run;
		const input = handsAt(c.script, t);
		const t0 = performance.now();
		const step = stepRun(run, input, rules);
		const dt = performance.now() - t0;
		times[t] = dt;
		run = step.run;

		if (gc && t === midTick) {
			collect();
			heapMid = process.memoryUsage().heapUsed;
		}

		// Track activity and a compact per-tick digest matching runner determinism.
		const scoutsNow = run.scouts!;
		const scoutsWas = was.scouts!;
		let spotted = 0;
		let moving = 0;
		for (let k = 0; k < scoutsNow.length; k++) {
			const s = scoutsNow[k]!;
			const w = scoutsWas[k]!;
			if (s.alert.state === 'spotted' && s.alert.sees) spotted++;
			const moved = Math.hypot(s.position.x - w.position.x, s.position.z - w.position.z);
			if (moved > 0.01) moving++;
			totalMetres += moved;
		}
		spottedSum += spotted;
		movingSum += moving;
		if ((rules.decoy?.code.loosePulses(run, rules).length ?? 0) > 0) pulseCallingTicks++;
		hash.update(
			JSON.stringify(
				scoutsNow.map((s) => [
					s.id,
					s.position.x,
					s.position.y,
					s.position.z,
					s.heading,
					s.alert.state,
					s.mind.next,
					s.mind.place
				])
			)
		);
	}

	if (gc) {
		heapBeforeFinalGc = process.memoryUsage().heapUsed;
		collect();
		heapEnd = process.memoryUsage().heapUsed;
	}

	const endJson = JSON.stringify(run);
	const scoutsEndJson = JSON.stringify(run.scouts ?? []);

	return {
		quantiles: quantilesOf(times),
		digest: hash.digest('hex'),
		final: sha(endJson),
		heapRetainedEndKB: gc ? (heapEnd - heapStart) / 1024 : null,
		heapSustainedSecondHalfKB: gc ? (heapEnd - heapMid) / 1024 : null,
		heapAllocPerTickKB: gc
			? Math.max(0, heapBeforeFinalGc - heapMid) / 1024 / Math.max(1, c.horizon - midTick)
			: null,
		serialized: {
			runStartBytes: Buffer.byteLength(startJson, 'utf8'),
			runEndBytes: Buffer.byteLength(endJson, 'utf8'),
			scoutsStartBytes: Buffer.byteLength(scoutsStartJson, 'utf8'),
			scoutsEndBytes: Buffer.byteLength(scoutsEndJson, 'utf8'),
			runKeys,
			scoutKeys
		},
		activity: {
			avgSpotted: r2(spottedSum / c.horizon),
			avgMoving: r2(movingSum / c.horizon),
			pulseCallingTicks,
			totalMetres: r1(totalMetres)
		}
	};
}

/**
 * Separate instrumented pass to collect exact neighbor checks, rays, and policy calls without
 * distorting tick timing or heap measurements. Also proves identical `digest` and `final`.
 */
export function runInstrumentedPass(c: SwarmCase): {
	readonly profile: SwarmProfile;
	readonly digest: string;
	readonly final: string;
} {
	const profile = createSwarmProfile();
	const rules = mindedRules(c, false, false, profile);
	let run: Run = beginRun(c, rules);
	const hash = createHash('sha256');
	for (let t = 0; t < c.horizon; t++) {
		const step = stepRun(run, handsAt(c.script, t), rules);
		run = step.run;
		hash.update(
			JSON.stringify(
				run.scouts!.map((s) => [
					s.id,
					s.position.x,
					s.position.y,
					s.position.z,
					s.heading,
					s.alert.state,
					s.mind.next,
					s.mind.place
				])
			)
		);
	}
	return { profile, digest: hash.digest('hex'), final: sha(JSON.stringify(run)) };
}

// ---- Saturated per-tick upper-bound probe ----

/**
 * Measures the worst-case ceiling if EVERY ordinary Scout queried `neighborView` + `choose`
 * on EVERY single tick in the tightly packed choke (isolating the O(N^2) local-awareness kernel).
 */
export function runSaturatedProbe(
	layouts: BenchLayouts,
	sizes: readonly number[],
	repeats: number,
	ticksPerRepeat = 120
): SaturatedRow[] {
	const c50 = buildBenchCase(layouts, 'choke-quiet', MAX_SCOUTS, 'shipped', 10);
	const rules = rulesFor(c50);
	const run50 = beginRun(c50, rules);
	const sight = rules.scouts!.world.sight;
	const weights = REFERENCE.weights;
	const sampleChoices = [
		{
			does: 'chase' as const,
			goal: 0,
			feasible: true,
			cues: { contact: 0.7 },
			toward: { ahead: 1, right: 0 }
		},
		{
			does: 'feel' as const,
			goal: 1,
			feasible: true,
			cues: { protoculture: 0.6 },
			toward: { ahead: 0.5, right: 0.866 }
		}
	];

	// Warm JIT on both kernels
	for (let k = 0; k < 20; k++) {
		for (const s of run50.scouts!.slice(0, LIVE_CAP)) {
			choose(weights, sampleChoices, NO_NEIGHBORS);
			choose(weights, sampleChoices, neighborView(s, run50.scouts!.slice(0, LIVE_CAP), sight));
		}
	}

	return sizes.map((scouts) => {
		const subset = run50.scouts!.slice(0, scouts);
		const aP95s: number[] = [];
		const bP95s: number[] = [];
		const dP95s: number[] = [];

		for (let r = 0; r < repeats; r++) {
			const order = r % 2 === 0 ? (['A', 'B'] as const) : (['B', 'A'] as const);
			let aP95 = 0;
			let bP95 = 0;
			for (const arm of order) {
				const ts: number[] = new Array<number>(ticksPerRepeat);
				for (let t = 0; t < ticksPerRepeat; t++) {
					const t0 = performance.now();
					for (let i = 0; i < subset.length; i++) {
						const s = subset[i]!;
						const view = arm === 'B' ? neighborView(s, subset, sight) : NO_NEIGHBORS;
						choose(weights, sampleChoices, view);
					}
					ts[t] = performance.now() - t0;
				}
				const q = quantilesOf(ts);
				if (arm === 'A') aP95 = q.p95;
				else bP95 = q.p95;
			}
			aP95s.push(aP95);
			bP95s.push(bP95);
			dP95s.push(bP95 - aP95);
		}

		// One instrumented tick for exact checks/rays/seen per tick
		const probe = { views: 0, checks: 0, rays: 0, seen: 0 };
		for (const s of subset) neighborView(s, subset, sight, undefined, NEIGHBORS, probe);

		return {
			scouts,
			tier: scouts <= LIVE_CAP ? 'live' : 'stress',
			aMs: spreadOf(aP95s),
			bMs: spreadOf(bP95s),
			deltaBMinusAMs: spreadOf(dP95s),
			checksPerTick: probe.checks,
			raysPerTick: probe.rays,
			seenPerTick: probe.seen
		};
	});
}

// ---- Full benchmark runner ----

export interface BenchOptions {
	readonly townName: string;
	readonly sizes: readonly number[];
	readonly workloads: readonly WorkloadName[];
	readonly ticks: number;
	readonly warmup: number;
	readonly repeats: number;
	readonly saturatedTicks?: number;
	readonly log?: (line: string) => void;
}

export function machineInfo(): MachineInfo {
	const cpus = os.cpus();
	return {
		platform: os.platform(),
		release: os.release(),
		arch: os.arch(),
		cpuModel: cpus[0]?.model.trim() ?? 'unknown',
		logicalCores: cpus.length,
		totalMemGB: r1(os.totalmem() / 1024 ** 3),
		node: process.version,
		runtime: 'tsx (Node)',
		gcExposed: typeof (globalThis as { gc?: () => void }).gc === 'function'
	};
}

export function revisionInfo(): RevisionInfo {
	const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
	return {
		sha: git('rev-parse', 'HEAD'),
		dirty: !!git('status', '--porcelain', '--', 'src', 'tools/invid', 'package.json')
	};
}

function diffKeys(from: readonly string[], to: readonly string[]): string[] {
	return to.filter((k) => !from.includes(k));
}

export function runBenchmark(opts: BenchOptions): BenchReport {
	const log = opts.log ?? ((s: string) => process.stderr.write(`${s}\n`));
	const layouts = buildLayouts(opts.townName);

	// Warm-up pass on both layouts and all 3 arms so V8 JIT compiles hot functions before timing.
	if (opts.warmup > 0) {
		log(`Warming up (${opts.warmup} ticks x 3 arms)...`);
		for (const mind of MINDS) {
			runTimedPass(
				buildBenchCase(
					layouts,
					'choke-pulse',
					Math.min(16, Math.max(...opts.sizes)),
					mind,
					opts.warmup
				)
			);
		}
	}

	const cells: CellResult[] = [];
	for (const workload of opts.workloads) {
		const layout: 'sparse' | 'choke' = workload.startsWith('sparse') ? 'sparse' : 'choke';
		const pulse: 'off' | 'on' = workload.endsWith('pulse') ? 'on' : 'off';

		for (const scouts of opts.sizes) {
			const byMind: Record<Mind, SingleRunOutcome[]> = { shipped: [], A: [], B: [] };
			const casesByMind: Record<Mind, SwarmCase> = {
				shipped: buildBenchCase(layouts, workload, scouts, 'shipped', opts.ticks),
				A: buildBenchCase(layouts, workload, scouts, 'A', opts.ticks),
				B: buildBenchCase(layouts, workload, scouts, 'B', opts.ticks)
			};

			// Repeated timed passes with balanced alternating arm order
			for (let r = 0; r < opts.repeats; r++) {
				for (const mind of armOrderFor(r)) {
					byMind[mind].push(runTimedPass(casesByMind[mind]));
				}
			}

			// Separate instrumented pass per arm + profiling invariance verification
			const arms = {} as Record<Mind, ArmResult>;
			for (const mind of MINDS) {
				const runs = byMind[mind];
				const first = runs[0]!;
				const inst = runInstrumentedPass(casesByMind[mind]);
				const deterministic = runs.every(
					(o) => o.digest === first.digest && o.final === first.final
				);
				const profilingInvariant = inst.digest === first.digest && inst.final === first.final;
				const p50Ms = spreadOf(runs.map((o) => o.quantiles.p50));
				const p95Ms = spreadOf(runs.map((o) => o.quantiles.p95));
				const p99Ms = spreadOf(runs.map((o) => o.quantiles.p99));
				const meanMs = spreadOf(runs.map((o) => o.quantiles.mean));
				const maxMs = spreadOf(runs.map((o) => o.quantiles.max));
				const hasHeap = runs.every((o) => o.heapRetainedEndKB !== null);
				arms[mind] = {
					mind,
					p50Ms,
					p95Ms,
					p99Ms,
					meanMs,
					maxMs,
					pctOfFrameP50: r2((p50Ms.median / FRAME_BUDGET_MS) * 100),
					pctOfFrameP95: r2((p95Ms.median / FRAME_BUDGET_MS) * 100),
					profile: inst.profile,
					heap: {
						available: hasHeap,
						retainedEndKB: hasHeap ? spreadOf(runs.map((o) => o.heapRetainedEndKB!)) : null,
						sustainedSecondHalfKB: hasHeap
							? spreadOf(runs.map((o) => o.heapSustainedSecondHalfKB!))
							: null,
						allocPerTickKB: hasHeap ? spreadOf(runs.map((o) => o.heapAllocPerTickKB!)) : null
					},
					serialized: first.serialized,
					activity: first.activity,
					digest: first.digest,
					final: first.final,
					deterministic,
					profilingInvariant,
					repeatTicksMs: runs.map((o) => o.quantiles)
				};
			}

			const pairDelta = (from: Mind, to: Mind): PairedDelta => ({
				p50Ms: spreadOf(
					Array.from(
						{ length: opts.repeats },
						(_, r) => byMind[to][r]!.quantiles.p50 - byMind[from][r]!.quantiles.p50
					)
				),
				p95Ms: spreadOf(
					Array.from(
						{ length: opts.repeats },
						(_, r) => byMind[to][r]!.quantiles.p95 - byMind[from][r]!.quantiles.p95
					)
				),
				p99Ms: spreadOf(
					Array.from(
						{ length: opts.repeats },
						(_, r) => byMind[to][r]!.quantiles.p99 - byMind[from][r]!.quantiles.p99
					)
				),
				addedRunKeys: diffKeys(arms[from].serialized.runKeys, arms[to].serialized.runKeys),
				addedScoutKeys: diffKeys(arms[from].serialized.scoutKeys, arms[to].serialized.scoutKeys),
				runEndBytesDelta: arms[to].serialized.runEndBytes - arms[from].serialized.runEndBytes,
				scoutsEndBytesDelta:
					arms[to].serialized.scoutsEndBytes - arms[from].serialized.scoutsEndBytes
			});

			const cell: CellResult = {
				workload,
				layout,
				pulse,
				scouts,
				tier: isStress({ scouts, soldiers: 0 }) ? 'stress' : 'live',
				ticks: opts.ticks,
				repeats: opts.repeats,
				arms,
				deltas: {
					aMinusShipped: pairDelta('shipped', 'A'),
					bMinusShipped: pairDelta('shipped', 'B'),
					bMinusA: pairDelta('A', 'B')
				}
			};
			cells.push(cell);
			log(
				`${workload.padEnd(13)} n=${String(scouts).padStart(2)} (${cell.tier.padEnd(6)})  ` +
					`shipped p95=${r3(arms.shipped.p95Ms.median).toFixed(3)}ms  ` +
					`A p95=${r3(arms.A.p95Ms.median).toFixed(3)}ms  ` +
					`B p95=${r3(arms.B.p95Ms.median).toFixed(3)}ms  ` +
					`Δ(B-S)=${(cell.deltas.bMinusShipped.p95Ms.median >= 0 ? '+' : '') + r3(cell.deltas.bMinusShipped.p95Ms.median).toFixed(3)}ms  ` +
					`B calls=${arms.B.profile.policyCalls} views=${arms.B.profile.neighbors.views} checks=${arms.B.profile.neighbors.checks} rays=${arms.B.profile.neighbors.rays}`
			);
		}
	}

	log('Running saturated per-tick neighborView + choose upper-bound probe...');
	const saturated = runSaturatedProbe(
		layouts,
		opts.sizes,
		opts.repeats,
		opts.saturatedTicks ?? 120
	);

	const disabledPathClean = cells.every(
		(c) =>
			c.arms.shipped.profile.steps === 0 &&
			c.arms.shipped.profile.policyCalls === 0 &&
			c.arms.shipped.profile.neighbors.views === 0 &&
			c.arms.shipped.profile.neighbors.checks === 0 &&
			c.arms.shipped.profile.neighbors.rays === 0 &&
			c.arms.A.profile.neighbors.views === 0 &&
			c.arms.A.profile.neighbors.checks === 0 &&
			c.arms.A.profile.neighbors.rays === 0
	);
	const allDeterministic = cells.every((c) => MINDS.every((m) => c.arms[m].deterministic));
	const allProfilingInvariant = cells.every((c) =>
		MINDS.every((m) => c.arms[m].profilingInvariant)
	);

	return {
		schema: 'invid-swarm-bench',
		version: 1,
		measuredAt: new Date().toISOString(),
		machine: machineInfo(),
		revision: revisionInfo(),
		config: {
			townName: opts.townName,
			townSeed: layouts.townSeed,
			sizes: opts.sizes,
			workloads: opts.workloads,
			ticks: opts.ticks,
			warmup: opts.warmup,
			repeats: opts.repeats,
			liveCap: LIVE_CAP,
			frameBudgetMs: r2(FRAME_BUDGET_MS),
			machCriticalMs: r2(MACH_CRITICAL_MS),
			targetDeltaP95Ms: TARGET_DELTA_P95_MS
		},
		disabledPathClean,
		allDeterministic,
		allProfilingInvariant,
		cells,
		saturated,
		replay: `node --expose-gc --import tsx tools/invid/swarm/bench.ts --town ${opts.townName} --sizes ${opts.sizes.join(',')} --workloads ${opts.workloads.join(',')} --ticks ${opts.ticks} --warmup ${opts.warmup} --repeats ${opts.repeats}`
	};
}

// ---- Formatting ----

const ms = (s: SpreadValue) => `${s.median.toFixed(3)} (±${s.halfSpread.toFixed(3)})`;
const signedMs = (s: SpreadValue) =>
	`${s.median >= 0 ? '+' : ''}${s.median.toFixed(3)} [${s.min >= 0 ? '+' : ''}${s.min.toFixed(3)}, ${s.max >= 0 ? '+' : ''}${s.max.toFixed(3)}]`;

export function formatMarkdown(report: BenchReport): string {
	const { machine, revision, config } = report;
	const lines: string[] = [
		`## Swarm simulation benchmark (#3508)`,
		``,
		`- **Machine:** ${machine.cpuModel} (${machine.logicalCores} logical, ${machine.totalMemGB} GB RAM), ${machine.platform} ${machine.release} (${machine.arch}), Node ${machine.node}, ${machine.runtime}, \`--expose-gc\`: ${machine.gcExposed ? 'on' : 'off'}`,
		`- **Revision:** \`${revision.sha.slice(0, 12)}\`${revision.dirty ? ' (dirty working tree)' : ''}`,
		`- **Samples:** ${config.repeats} repeats × ${config.ticks} ticks (${((config.ticks * STEP_MS) / 1000).toFixed(1)} s sim each, ${config.warmup} warmup ticks, alternating arm order), town \`${config.townName}\` (seed ${config.townSeed})`,
		`- **Budgets:** 60 FPS frame = ${config.frameBudgetMs} ms; Mach 20% headroom critical path = ${config.machCriticalMs} ms; provisional incremental sim p95 target at live cap (${config.liveCap}) = ${config.targetDeltaP95Ms.toFixed(2)} ms`,
		`- **Checks:** disabled path avoids social queries = **${report.disabledPathClean ? 'PASS' : 'FAIL'}**; repeated-run determinism = **${report.allDeterministic ? 'PASS' : 'FAIL'}**; profiling invariance = **${report.allProfilingInvariant ? 'PASS' : 'FAIL'}**`,
		`- **Replay:** \`${report.replay}\``,
		``,
		`### Full \`stepRun\` simulation tick cost (ms, median ± half-spread across repeats)`,
		``,
		`| Workload | N | Tier | Shipped p50 / p95 / p99 | A p50 / p95 / p99 | B p50 / p95 / p99 | Δ(B−Shipped) p95 [min, max] | B p95 % of 16.67 ms | B calls / views / checks / rays |`,
		`|---|---:|---|---|---|---|---|---:|---|`
	];

	for (const c of report.cells) {
		const [s, a, b] = [c.arms.shipped, c.arms.A, c.arms.B];
		const bp = b.profile;
		lines.push(
			`| \`${c.workload}\` | ${c.scouts} | ${c.tier} | ` +
				`${s.p50Ms.median.toFixed(3)} / ${s.p95Ms.median.toFixed(3)} / ${s.p99Ms.median.toFixed(3)} | ` +
				`${a.p50Ms.median.toFixed(3)} / ${a.p95Ms.median.toFixed(3)} / ${a.p99Ms.median.toFixed(3)} | ` +
				`${b.p50Ms.median.toFixed(3)} / ${b.p95Ms.median.toFixed(3)} / ${b.p99Ms.median.toFixed(3)} | ` +
				`${signedMs(c.deltas.bMinusShipped.p95Ms)} | ` +
				`${b.pctOfFrameP95.toFixed(1)}% | ` +
				`${bp.policyCalls} / ${bp.neighbors.views} / ${bp.neighbors.checks} / ${bp.neighbors.rays} |`
		);
	}

	lines.push(
		``,
		`### Activity, heap growth (\`--expose-gc\`), and serialized state (\`B\` vs \`shipped\`)`,
		``,
		`| Workload | N | Pulse ticks | B avg spotted / moving | B stays / place / round | B sustained 2nd-half heap KB [min, max] | B alloc KB/tick | Added \`Run\`/\`Scout\` keys | \`scouts\` end bytes Δ(B−S) |`,
		`|---|---:|---:|---|---|---|---|---|---:|`
	);
	for (const c of report.cells) {
		const b = c.arms.B;
		const h = b.heap;
		const heapStr =
			h.available && h.sustainedSecondHalfKB
				? `${h.sustainedSecondHalfKB.median >= 0 ? '+' : ''}${h.sustainedSecondHalfKB.median.toFixed(1)} [${h.sustainedSecondHalfKB.min.toFixed(1)}, ${h.sustainedSecondHalfKB.max.toFixed(1)}]`
				: 'unavailable (no --expose-gc)';
		const allocStr =
			h.available && h.allocPerTickKB ? `${h.allocPerTickKB.median.toFixed(1)}` : 'n/a';
		const d = c.deltas.bMinusShipped;
		const keysStr =
			d.addedRunKeys.length || d.addedScoutKeys.length
				? `Run:+${d.addedRunKeys.join(',')}; Scout:+${d.addedScoutKeys.join(',')}`
				: '0 / 0';
		lines.push(
			`| \`${c.workload}\` | ${c.scouts} | ${b.activity.pulseCallingTicks} | ` +
				`${b.activity.avgSpotted.toFixed(1)} / ${b.activity.avgMoving.toFixed(1)} | ` +
				`${b.profile.byKind.stays} / ${b.profile.byKind.place} / ${b.profile.byKind.round} | ` +
				`${heapStr} | ${allocStr} | ${keysStr} | ${d.scoutsEndBytesDelta >= 0 ? '+' : ''}${d.scoutsEndBytesDelta} B |`
		);
	}

	lines.push(
		``,
		`### Saturated per-tick local-awareness kernel (\`neighborView\` + \`choose\` for every Scout every tick, packed choke)`,
		``,
		`| N | Tier | A p95 ms | B p95 ms | Δ(B−A) p95 ms | Checks/tick | Rays/tick | Seen/tick |`,
		`|---:|---|---|---|---|---:|---:|---:|`
	);
	for (const row of report.saturated) {
		lines.push(
			`| ${row.scouts} | ${row.tier} | ${ms(row.aMs)} | ${ms(row.bMs)} | ${signedMs(row.deltaBMinusAMs)} | ${row.checksPerTick} | ${row.raysPerTick} | ${row.seenPerTick} |`
		);
	}

	return lines.join('\n');
}

// ---- CLI ----

const FLAGS = ['--quick'];
const VALUES = [
	'--town',
	'--sizes',
	'--workloads',
	'--ticks',
	'--warmup',
	'--repeats',
	'--json',
	'--md'
];

export function parseBenchArgs(argv: readonly string[]): BenchOptions & {
	readonly json: string | null;
	readonly md: string | null;
} {
	const has = (flag: string) => argv.includes(flag);
	const val = (name: string): string | undefined => {
		const i = argv.indexOf(name);
		return i >= 0 ? argv[i + 1] : undefined;
	};
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i]!;
		if (FLAGS.includes(a)) continue;
		if (!VALUES.includes(a)) throw new Error(`Unknown option: ${a}`);
		if (argv[++i] === undefined) throw new Error(`${a} requires a value`);
	}
	const quick = has('--quick');
	const townName = val('--town') ?? 'development-01';
	const sizesRaw = val('--sizes');
	const sizes = sizesRaw ? sizesRaw.split(',').map(Number) : quick ? [1, 5, 16] : [...SIZES];
	for (const n of sizes) {
		if (!Number.isInteger(n) || n < 1 || n > MAX_SCOUTS)
			throw new Error(`Invalid size ${n}: expected integer 1..${MAX_SCOUTS}`);
	}
	const workloadsRaw = val('--workloads');
	const workloads = (workloadsRaw ? workloadsRaw.split(',') : [...WORKLOADS]) as WorkloadName[];
	for (const w of workloads) {
		if (!(WORKLOADS as readonly string[]).includes(w))
			throw new Error(`Unknown workload ${w}: expected ${WORKLOADS.join(', ')}`);
	}
	const whole = (name: string, fallback: number, min: number) => {
		const raw = val(name);
		const n = raw === undefined ? fallback : Number(raw);
		if (!Number.isInteger(n) || n < min) throw new Error(`${name} wants integer >= ${min}`);
		return n;
	};
	return {
		townName,
		sizes,
		workloads,
		ticks: whole('--ticks', quick ? 240 : 480, 10),
		warmup: whole('--warmup', quick ? 60 : 120, 0),
		repeats: whole('--repeats', quick ? 2 : 5, 1),
		json: val('--json') ?? null,
		md: val('--md') ?? null
	};
}

function main(argv: readonly string[]): number {
	const opts = parseBenchArgs(argv);
	const report = runBenchmark(opts);
	const md = formatMarkdown(report);
	console.log(md);
	if (opts.json) {
		mkdirSync(dirname(opts.json), { recursive: true });
		writeFileSync(opts.json, `${JSON.stringify(report, null, '\t')}\n`);
	}
	if (opts.md) {
		mkdirSync(dirname(opts.md), { recursive: true });
		writeFileSync(opts.md, `${md}\n`);
	}
	if (!report.disabledPathClean || !report.allDeterministic || !report.allProfilingInvariant) {
		process.stderr.write('FAIL: benchmark invariant check failed\n');
		return 1;
	}
	return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
	process.exit(main(process.argv.slice(2)));
