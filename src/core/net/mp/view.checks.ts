// What view.test.ts and view.sweep.test.ts share (#2713).
import { createHarness, type HarnessOptions } from './harness';
import type { Pose } from './messages';
import { line, record } from './script.checks';
import { worldView, type WorldView } from './view';

export const SEARCH = '?biome=city&mptabs=on&waves=off';
/** Ticks the players act for (a multiple of three: the last batch goes out whole). */
export const ACTS = 90;
/** When player 2 climbs out and leaves the Veritech parked. */
export const OUT_AT = 45;

/** Player 1 flies its line; player 2 flies, then walks on with the craft parked where it stopped. */
export function poseOf(player: number, tick: number): Pose {
	if (player === 0 || tick < OUT_AT) return line(player, tick);
	const left = line(player, OUT_AT - 1);
	const half = 0.4;
	return {
		tick,
		body: 'pilot',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x: left.x + 3,
		y: 0,
		z: left.z + (tick - OUT_AT) * 0.05,
		qx: 0,
		qy: Math.sin(half),
		qz: 0,
		qw: Math.cos(half),
		parked: {
			form: 'guardian',
			progress: 1,
			stand: 0,
			park: 0,
			x: left.x,
			y: 0,
			z: left.z,
			qx: left.qx,
			qy: left.qy,
			qz: left.qz,
			qw: left.qw
		}
	};
}

/** Two pages in one room, acting for `ACTS` ticks, then quiet long enough for every pose to land. */
export function room(over: Partial<HarnessOptions> = {}) {
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 5,
		pipes: { delay: 30, jitter: 10 },
		names: ['Rick', 'Max'],
		citySeeds: [101, 202],
		script: (player, tick) =>
			tick < ACTS ? { record: record(tick), pose: poseOf(player, tick) } : null,
		...over
	});
	h.run(3000);
	return h;
}

/** Page `i`'s view: its own roll is a different city from the other's. */
export function viewOf(h: ReturnType<typeof room>, i: number, atMs = 2900): WorldView {
	return worldView({
		search: SEARCH,
		fresh: () => [101, 202][i]!,
		client: h.clients[i]!,
		own: poseOf(i, ACTS - 1),
		atMs
	});
}
