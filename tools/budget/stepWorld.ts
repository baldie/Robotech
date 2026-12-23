// `npm run budget:world` (#2429, multiplayer spec section 11 rule 6): what one
// tick of a shared world costs. Milliseconds in node are a budget file, not a
// Vitest assertion: `stepWorld` (core/players/world) runs a real city's rules
// for 1 and for 8 scripted players, and the median tick is compared with
// `tools/budget/step-world.json`. It fails at twice a stored figure, so a
// doubling is caught and a noisy runner is not. The heap of one world is
// recorded beside it, not judged. The host that steps worlds is chosen on
// these numbers (spec section 9).
//
// It measures the code bundled, as the host runs it (`relay:bundle`): `tsx`
// names every function it makes, a fifth of the step that no host pays.
//
//   npm run budget:world                 (measure and judge)
//   npm run budget:world -- --update     (store today's numbers)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { stepGuardian } from '../../src/core/guardian/guardian.ts';
import { gunAim } from '../../src/core/guardian/view.ts';
import { buildCityRules } from '../../src/core/net/cityRules.ts';
import { cityRulesData } from '../../src/core/net/rules.ts';
import { startRun } from '../../src/core/net/start.ts';
import * as onFoot from '../../src/core/onfoot/index.ts';
import {
	createWorld,
	joinWorld,
	SOLO,
	stepWorld,
	type World
} from '../../src/core/players/world.ts';
import { sampleInput } from '../../src/core/net/input.ts';
import { createPredictor } from '../../src/core/net/predict.ts';
import { viewOf } from '../../src/core/net/view.ts';
import { stepReads, type Run, type RunInput, type RunRules } from '../../src/core/run.ts';

export const WORLD_PATH = resolve(import.meta.dirname, 'step-world.json');

export interface WorldBudget {
	/** Median milliseconds one tick of the world takes, by how many players it holds. */
	readonly msPerTick: Readonly<Record<number, number>>;
	/** Median milliseconds a correction's replay of `REPLAYED` steps takes in all (#2432, core/net/predict). */
	readonly msReplay: number;
	/** Heap bytes one world of 8 holds, its city's rules with it. Recorded, not judged. */
	readonly heapWorld: number;
	readonly note: string;
}

/** The steps in the replay measured: a correction at a 330 ms round trip. */
export const REPLAYED = 20;

/** Past this many times a stored figure, the tick is over budget. */
export const WORLD_SLACK = 2;

const round = (ms: number) => Number(ms.toPrecision(3));
const crowd = (n: number) => `${n} player${n === 1 ? '' : 's'}`;

export function judgeWorld(
	measured: Pick<WorldBudget, 'msPerTick' | 'msReplay'>,
	budget: WorldBudget
): string[] {
	const replay =
		measured.msReplay > budget.msReplay * WORLD_SLACK
			? [
					`A replay of ${REPLAYED} steps takes ${round(measured.msReplay)} ms, past ${WORLD_SLACK}x the stored ${budget.msReplay} ms.`
				]
			: [];
	const ticks = Object.entries(budget.msPerTick).flatMap(([players, stored]) => {
		const ms = measured.msPerTick[Number(players)] ?? 0;
		return ms > stored * WORLD_SLACK
			? [
					`stepWorld takes ${round(ms)} ms a tick for ${crowd(Number(players))}, past ${WORLD_SLACK}x the stored ${stored} ms.`
				]
			: [];
	});
	return [...ticks, ...replay];
}

const SEED = 4242;

/** A city's rules, as a hosted room builds them. Nobody dies, so nobody's step goes quiet. */
const cityRules = (): RunRules =>
	buildCityRules(
		cityRulesData(`?cityseed=${SEED}&death=off`, { seed: SEED, lowPower: false, arrival: true }),
		{ core: { stepGuardian }, view: { gunAim }, foot: onFoot }
	);

/** How player `k` starts: at the stick, or (every fourth) out on foot. The first is at the stick. */
const starts = (rules: RunRules, k: number): Run =>
	startRun(rules, {
		from: 'chase',
		speed: 150,
		stages: k % 4 === 3 ? [{ kind: 'repair', pose: 'craft', out: null }] : [{ kind: 'song' }]
	});

/**
 * Player `k`'s hands at tick `t`: the stick and the look wander, the trigger
 * is held half the time. The first goes to Guardian (the dearest step), the
 * next to Battloid, the next stays in Fighter, the fourth walks.
 */
function hands(k: number, t: number): RunInput {
	const u = t + k * 97;
	return {
		launch: () => false,
		intent: () => ({
			pitch: Math.sin(u / 37) * 0.3,
			yaw: Math.cos(u / 23) * 0.4,
			roll: 0,
			throttle: 0.7,
			boost: u % 90 < 20
		}),
		transform: () => t === 5 && k % 4 === 0,
		hold: () => t === 5 && k % 4 === 1,
		fire: () => u % 60 < 30,
		missile: () => u % 180 === 0,
		foot: () => ({ ...onFoot.STAND_STILL, forward: 1, turn: Math.sin(u / 61) * 0.02 })
	};
}

/** A world of `players`, and one tick of it. */
function crowded(players: number, rules: RunRules) {
	const id = (k: number) => `p${k}`;
	let world: World = createWorld(starts(rules, 0), id(0));
	for (let k = 1; k < players; k++) world = joinWorld(world, id(k), starts(rules, k));
	return {
		get world() {
			return world;
		},
		tick(t: number) {
			const inputs = Object.fromEntries(
				Array.from({ length: players }, (_, k) => [id(k), hands(k, t)])
			);
			world = stepWorld(world, inputs, rules).world;
		}
	};
}

/** Steps a world of `players` scripted players for `ticks` ticks: the median ms a tick, and how far its clock went. */
export function measureWorld(
	players: number,
	ticks: number,
	rules: RunRules = cityRules()
): { ms: number; clock: number } {
	const room = crowded(players, rules);
	const from = room.world.clock;
	const times: number[] = [];
	for (let t = 1; t <= ticks; t++) {
		const start = performance.now();
		room.tick(t);
		times.push(performance.now() - start);
	}
	times.sort((a, b) => a - b);
	return { ms: times[Math.floor(times.length / 2)] ?? 0, clock: room.world.clock - from };
}

/**
 * What a correction costs a page (#2432): the player at the dearest step is
 * `REPLAYED` records ahead when the server moves them, and every one is
 * stepped again. The median ms of `times` of them, start to end; a page
 * spreads it over ticks (core/net/predict `REPLAY_PER_STEP`).
 */
export function measureReplay(times: number, rules: RunRules = cityRules()): number {
	const view = viewOf(createWorld(starts(rules, 0)), SOLO, rules);
	const all: number[] = [];
	for (let n = 0; n < times; n++) {
		const client = createPredictor();
		client.begin(view, rules);
		let base = view;
		for (let t = 0; t <= WARM + REPLAYED; t++) {
			const reads = stepReads(client.run, rules);
			client.step(sampleInput(hands(0, t), t, reads), rules);
			if (t === WARM) base = client.run;
		}
		const { craft } = base;
		const position = { ...craft.position, y: craft.position.y + 1 };
		client.take({
			through: { tick: WARM },
			view: { ...base, craft: { ...craft, position } }
		});
		const start = performance.now();
		while (!client.drift.corrections) client.settle();
		all.push(performance.now() - start);
	}
	return all.sort((a, b) => a - b)[Math.floor(times / 2)]!;
}
/** Ticks before the replay: the player is through the change to Guardian. */
const WARM = 60;

/** Heap bytes one world of 8 holds after ten seconds of play, its rules with it (needs `--expose-gc` to be steady). */
function measureHeap(): number {
	const gc = (globalThis as { gc?: () => void }).gc;
	gc?.();
	const before = process.memoryUsage().heapUsed;
	const room = crowded(8, cityRules());
	for (let t = 1; t <= 600; t++) room.tick(t);
	gc?.();
	const after = process.memoryUsage().heapUsed;
	return room.world.clock > 0 ? Math.max(0, after - before) : 0;
}

/** The median of `runs` runs' medians, for 1 player and for 8: the stopwatch's noise, mostly gone. */
export function measure(runs = 5, ticks = 400): Omit<WorldBudget, 'note'> {
	const rules = cityRules();
	measureWorld(8, 300, rules);
	const median = (players: number) => {
		const all = Array.from({ length: runs }, () => measureWorld(players, ticks, rules).ms);
		return round(all.sort((a, b) => a - b)[Math.floor(runs / 2)]!);
	};
	return {
		msPerTick: { 1: median(1), 8: median(8) },
		msReplay: round(measureReplay(15, rules)),
		heapWorld: measureHeap()
	};
}

/** `measure` from this very file, bundled as the relay is (tools/multiplayer/bundle). */
async function measureBundled(): Promise<Omit<WorldBudget, 'note'>> {
	const { build } = await import('vite');
	const outDir = mkdtempSync(join(tmpdir(), 'step-world-'));
	try {
		await build({
			configFile: false,
			root: resolve(import.meta.dirname, '..', '..'),
			publicDir: false,
			logLevel: 'warn',
			build: {
				ssr: 'tools/budget/stepWorld.ts',
				outDir,
				emptyOutDir: true,
				target: 'node22',
				minify: false,
				rollupOptions: {
					external: ['vite'],
					output: { format: 'es', entryFileNames: 'world.mjs', codeSplitting: false }
				}
			},
			ssr: { target: 'node', noExternal: true }
		});
		const file = pathToFileURL(join(outDir, 'world.mjs')).href;
		return ((await import(file)) as { measure: typeof measure }).measure();
	} finally {
		rmSync(outDir, { recursive: true, force: true });
	}
}

async function main(argv: readonly string[]) {
	const measured = await measureBundled();
	const { msPerTick, msReplay, heapWorld } = measured;
	const line = `${msPerTick[1]} ms a tick for ${crowd(1)}, ${msPerTick[8]} ms for ${crowd(8)} (${round(msPerTick[8]! * 60)} ms of CPU a second); ${msReplay} ms a replay of ${REPLAYED} steps; heap ${(heapWorld / 1e6).toFixed(1)} MB a world`;
	if (argv.includes('--update')) {
		const budget: WorldBudget = {
			...measured,
			note: 'npm run budget:world -- --update (#2429). Fails past 2x msPerTick or msReplay; the heap is recorded, not judged.'
		};
		writeFileSync(WORLD_PATH, `${JSON.stringify(budget, null, '\t')}\n`);
		console.log(`Stored: ${line}`);
		return 0;
	}
	const budget = JSON.parse(readFileSync(WORLD_PATH, 'utf8')) as WorldBudget;
	const over = judgeWorld(measured, budget);
	console.log(
		`stepWorld: ${line} (budget ${budget.msPerTick[1]}, ${budget.msPerTick[8]} and ${budget.msReplay} ms, fails past ${WORLD_SLACK}x)`
	);
	for (const o of over) console.error(o);
	return over.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	process.exit(await main(process.argv.slice(2)));
