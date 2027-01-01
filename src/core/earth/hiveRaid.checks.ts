// A raid on the hive by Cyclone (#4366), ridden by a script that knows the way and never
// dodges: in by the big way, off at a heap of canisters, back on, and out. What a player
// does better (fights, turns, runs) and worse (it knows where all is) is left to the player.
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { STAND_STILL } from '../onfoot';
import { code, hands } from '../players/hands.checks';
import { besideBike, stepRun, type Run, type RunInput } from '../run';
import { riding } from './armourSkid.checks';
import { fromHive, HIVE } from './hive';
import type { Spot } from './openGround';
import { dataOf, townOf } from './scout.checks';

const WAVE_TWO = '&alphahives=on&at=chase&wave=2';
const off = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** As far out as this (m) it has got away. */
const AWAY = HIVE.reach + 25;

export interface Raid {
	readonly out: boolean;
	/** What is on the belt at the end, in canisters, and how long it took (s). */
	readonly cans: number;
	readonly sec: number;
}

/** In wave two, town `seed`, at `top` m/s in the open and `slow` among the canisters. */
export function raid(seed: number, top: number, slow: number): Raid {
	const r = buildCityRules(dataOf(seed, WAVE_TWO), code, { sim: townOf(seed, WAVE_TWO).sim });
	const h = r.hive!.at;
	const [s, c] = [Math.sin(h.turn), Math.cos(h.turn)];
	/** `out` along the big way in, and `side` of it, where no flower holds a wheel. */
	const at = (out: number, side: number) => ({
		x: h.x + s * out + c * side,
		z: h.z + c * out - s * side
	});
	const start = startRun(r, { from: 'deck', speed: 0, stages: [] });
	const from = at(130, 7);
	let run: Run = {
		...riding(r, from.x, from.z, h.turn + Math.PI, 28),
		...{ scouts: start.scouts!, hive: start.hive!, hand: start.hand! },
		tank: { level: 3.5, max: 10 }
	};
	const body = () => run.drive ?? run.foot!.position;
	/** Toward `to`, riding or on foot. */
	const go = (to: Spot, open: boolean): RunInput => {
		const p = body();
		const yaw = Math.atan2(to.x - p.x, to.z - p.z);
		const d = run.drive;
		if (!d) {
			run = { ...run, foot: { ...run.foot!, yaw, facing: yaw } };
			return hands({ foot: () => ({ ...STAND_STILL, forward: 1, sprint: true }) });
		}
		const turn = Math.atan2(Math.sin(yaw - d.heading), Math.cos(yaw - d.heading));
		const most = Math.abs(turn) > 0.7 ? 8 : open ? top : off(to, p) < 8 ? slow * 0.7 : slow;
		const v = Math.hypot(d.vx, d.vz);
		const right = Math.max(-1, Math.min(1, turn * 3));
		return hands({
			foot: () => ({ ...STAND_STILL, right, forward: v > most + 2 ? -1 : 0, gas: v < most })
		});
	};
	/** The Use, pressed and let go, over and over. */
	const uses = (input: RunInput, t: number): RunInput => ({
		...input,
		exit: () => t % 20 === 0,
		exitTap: () => t % 20 === 4
	});
	const heap = () =>
		run
			.hand!.dropped.filter(({ item }) => item.kind === 'cell' && item.hive !== undefined)
			.map((d) => d.at)
			.sort((a, b) => off(a, body()) - off(b, body()))[0];
	const ways = { in: [at(50, 7), at(32, 6)], out: [at(28, 6), at(50, 7), at(140, 7)] };
	let leg = 0;
	let phase: 'in' | 'grab' | 'mount' | 'out' = 'in';
	let t = 0;
	for (; t < 90 * 60 && !run.death.mia; t++) {
		let input: RunInput;
		const left = heap();
		const bike = [...run.cars!].sort((a, b) => off(a, body()) - off(b, body()))[0]!;
		if (phase === 'in' && fromHive(h, body()) < 36) phase = 'grab';
		if (phase === 'grab' && (run.cells!.belt > 8.9 || !left)) phase = 'mount';
		if (phase === 'mount' && run.drive) [phase, leg] = ['out', 0];
		if (phase === 'out' && fromHive(h, body()) > AWAY) break;
		if (phase === 'grab')
			input = run.drive && off(left!, body()) < 7 ? uses(hands(), t) : go(left!, false);
		else if (phase === 'mount') {
			input = go(bike, false);
			if (besideBike(run, r)) input = uses(input, t);
		} else {
			const way = ways[phase];
			if (leg < way.length - 1 && off(way[leg]!, body()) < 4) leg++;
			input = go(way[leg]!, true);
		}
		run = stepRun(run, input, r).run;
	}
	const out = !run.death.mia && fromHive(h, body()) > AWAY;
	return { out, cans: run.cells!.belt / 3, sec: t / 60 };
}
