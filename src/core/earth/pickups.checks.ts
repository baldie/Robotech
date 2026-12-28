// What the pickups' tests share (#3436): a town to play them in, and every tick
// of Protoculture there is in a run, wherever it has got to.
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code } from '../players/stepWorld.checks';
import type { Run } from '../run';
import { CELLS, type Cells } from './cells';
import { at, dataOf, townOf } from './scout.checks';

export const { sim, world } = townOf(5);
export const rules = buildCityRules(dataOf(5, '&scout=off'), code, { sim });

/** Down the main street, clear of everything. */
export const STREET = { x: -60, z: 0 };
export const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;

/** The pilot at (x, z) facing +z, `belt` ticks on them, `level` in the tank, and nothing new turning up. */
export function standing(x: number, z: number, belt = 0, level = 3.5, r = rules): Run {
	const run = placePilot(startRun(r, { from: 'deck', speed: 0, stages: [] }), r, at(x, z), 0);
	return {
		...run,
		scouts: [],
		tank: { ...run.tank!, level },
		cells: { ...run.cells!, belt, whole: belt, nextMs: 1e9 }
	};
}
/** `run` with `cells` changed. */
export const withCells = (run: Run, cells: Partial<Cells>): Run => ({
	...run,
	cells: { ...run.cells!, ...cells }
});
/** `run` with a canister lying at (x, z). */
export const canister = (run: Run, x: number, z: number): Run => ({
	...run,
	hand: {
		...run.hand!,
		dropped: [
			...run.hand!.dropped,
			{ id: run.hand!.next, item: { kind: 'cell' }, at: at(x, z), yaw: 0 }
		],
		next: run.hand!.next + 1
	}
});
/** `run` with `n` loose beads of `ticks` each lying round (x, z). */
export const beads = (run: Run, x: number, z: number, n: number, ticks: number): Run =>
	withCells(run, {
		droplets: [
			...(run.cells!.droplets ?? []),
			...Array.from({ length: n }, (_, k) => {
				const spot = at(x + 0.2 * Math.cos(k), z + 0.2 * Math.sin(k));
				return { at: spot, from: spot, ticks, downAt: run.clock - 5000 };
			})
		]
	});

const sum = (all: readonly { readonly ticks: number }[] | undefined) =>
	(all ?? []).reduce((n, d) => n + d.ticks, 0);

/** Every tick of it there is: in the tank, on the pilot, in the air and on the ground. */
export function total(run: Run): number {
	const { belt, pod, droplets, flying } = run.cells!;
	const lying = run.hand!.dropped.reduce(
		(n, { item }) => n + (item.kind === 'cell' ? (item.pod ?? CELLS.cell) : 0),
		0
	);
	return run.tank!.level + belt + (pod ?? 0) + sum(droplets) + sum(flying) + lying;
}
