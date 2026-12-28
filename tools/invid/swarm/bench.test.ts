// Deterministic checks for the swarm benchmark (#3508).
// No wall-time assertions in shared CI: only layout validity, disabled-path isolation,
// profiling invariance, determinism, serialized-state parity, and CLI/math correctness.
import { describe, expect, it } from 'vitest';
import { faultsOf, isStress, misplaced, SIZES } from './cases';
import {
	ARM_ORDERS,
	armOrderFor,
	buildBenchCase,
	buildLayouts,
	formatMarkdown,
	LIVE_CAP,
	parseBenchArgs,
	quantilesOf,
	runBenchmark,
	runInstrumentedPass,
	spreadOf,
	WORKLOADS,
	type BenchLayouts
} from './bench';

let cachedLayouts: BenchLayouts | null = null;
const getLayouts = () => (cachedLayouts ??= buildLayouts('development-01'));

describe('benchmark layouts and case validity (#3508)', () => {
	it('builds valid 50-Scout sparse street and tightly packed choke layouts on real Earth ground', () => {
		const layouts = getLayouts();
		expect(layouts.sparse.starts).toHaveLength(50);
		expect(layouts.choke.starts).toHaveLength(50);
		expect(layouts.sparse.proof.minSpacingM).toBeGreaterThanOrEqual(8);
		expect(layouts.choke.proof.gapWideM).toBeGreaterThan(5);

		for (const workload of WORKLOADS) {
			const c50 = buildBenchCase(layouts, workload, 50, 'B', 120);
			expect(faultsOf(c50), `${workload} faults`).toEqual([]);
			expect(misplaced(c50, layouts.town.world), `${workload} misplaced`).toEqual([]);
			expect(isStress(c50)).toBe(true);

			const c16 = buildBenchCase(layouts, workload, LIVE_CAP, 'shipped', 120);
			expect(isStress(c16)).toBe(false);
		}
	});

	it('builds matched shipped/A/B cases across every requested count 1..50', () => {
		const layouts = getLayouts();
		for (const n of SIZES) {
			const [s, a, b] = (['shipped', 'A', 'B'] as const).map((mind) =>
				buildBenchCase(layouts, 'choke-pulse', n, mind, 120)
			);
			expect(a!.invid).toEqual(s!.invid);
			expect(b!.invid).toEqual(s!.invid);
			expect(a!.player).toEqual(s!.player);
			expect(b!.player).toEqual(s!.player);
			expect(a!.script).toEqual(s!.script);
			expect(b!.script).toEqual(s!.script);
		}
	});
});

describe('disabled path, profiling invariance, and determinism (#3508)', () => {
	it('runs sparse and choke with pulse off/on, confirms zero social queries when disabled, and proves profiling does not change outcomes', () => {
		const report = runBenchmark({
			townName: 'development-01',
			sizes: [5],
			workloads: ['sparse-quiet', 'choke-pulse'],
			ticks: 150,
			warmup: 0,
			repeats: 2,
			saturatedTicks: 10,
			log: () => {}
		});

		expect(report.disabledPathClean).toBe(true);
		expect(report.allDeterministic).toBe(true);
		expect(report.allProfilingInvariant).toBe(true);
		expect(report.cells).toHaveLength(2);

		const [quiet, pulse] = report.cells;
		// Quiet has no cracked-cell pulse; pulse-on activates calling cells.
		expect(quiet!.arms.B.activity.pulseCallingTicks).toBe(0);
		expect(pulse!.arms.B.activity.pulseCallingTicks).toBeGreaterThan(0);

		for (const cell of report.cells) {
			// Disabled paths never invoke neighbor queries.
			expect(cell.arms.shipped.profile).toEqual({
				steps: 0,
				policyCalls: 0,
				byKind: { stays: 0, place: 0, round: 0 },
				choicesEvaluated: 0,
				neighbors: { views: 0, checks: 0, rays: 0, seen: 0 }
			});
			expect(cell.arms.A.profile.neighbors).toEqual({ views: 0, checks: 0, rays: 0, seen: 0 });
			// Active B performs social queries when choosing.
			expect(cell.arms.B.profile.neighbors.views).toBeGreaterThan(0);
			expect(cell.arms.B.profile.neighbors.checks).toBeGreaterThan(0);
			// Zero added serialized fields on Run or Scout.
			expect(cell.deltas.aMinusShipped.addedRunKeys).toEqual([]);
			expect(cell.deltas.aMinusShipped.addedScoutKeys).toEqual([]);
			expect(cell.deltas.bMinusShipped.addedRunKeys).toEqual([]);
			expect(cell.deltas.bMinusShipped.addedScoutKeys).toEqual([]);
		}

		// Markdown formatting includes key sections and replay instructions.
		const md = formatMarkdown(report);
		expect(md).toContain('Swarm simulation benchmark (#3508)');
		expect(md).toContain('16.67 ms');
		expect(md).toContain('Saturated per-tick local-awareness kernel');
		expect(md).toContain(report.replay);
	});

	it('replays the instrumented pass with the exact same digest twice', () => {
		const c = buildBenchCase(getLayouts(), 'choke-pulse', 5, 'B', 100);
		const first = runInstrumentedPass(c);
		const second = runInstrumentedPass(c);
		expect(second).toEqual(first);
		expect(first.profile.neighbors.views).toBeGreaterThan(0);
	});
});

describe('statistics, alternating order, and CLI args (#3508)', () => {
	it('computes quantiles and repeat spread cleanly', () => {
		const q = quantilesOf([10, 2, 8, 4, 6]);
		expect(q).toEqual({ p50: 6, p95: 8, p99: 8, mean: 6, max: 10 });
		expect(spreadOf([1, 3, 5])).toEqual({ median: 3, min: 1, max: 5, halfSpread: 2 });
		expect(spreadOf([1, 2, 4, 5])).toEqual({ median: 3, min: 1, max: 5, halfSpread: 2 });
	});

	it('rotates arm order across repeats', () => {
		const seen = new Set(ARM_ORDERS.map((_, i) => armOrderFor(i).join(',')));
		expect(seen.size).toBe(ARM_ORDERS.length);
		expect(armOrderFor(0)).not.toEqual(armOrderFor(1));
	});

	it('parses valid CLI options and rejects bad ones', () => {
		expect(parseBenchArgs([])).toMatchObject({
			townName: 'development-01',
			sizes: [...SIZES],
			workloads: [...WORKLOADS],
			ticks: 480,
			warmup: 120,
			repeats: 5
		});
		expect(parseBenchArgs(['--quick'])).toMatchObject({
			sizes: [1, 5, 16],
			ticks: 240,
			warmup: 60,
			repeats: 2
		});
		expect(() => parseBenchArgs(['--sizes', '0'])).toThrow(/Invalid size/);
		expect(() => parseBenchArgs(['--sizes', '51'])).toThrow(/Invalid size/);
		expect(() => parseBenchArgs(['--workloads', 'bogus'])).toThrow(/Unknown workload/);
		expect(() => parseBenchArgs(['--unknown'])).toThrow(/Unknown option/);
	});
});
