/**
 * The tactical intruder's cost (#192): ten enemies, each stepped every fixed
 * step, over a minute of play with the player circling. Prints the mean cost
 * per frame for all ten and the cost of one decision. Not in CI: timing is
 * the machine's, not the code's. `npx tsx tools/ai-bench.ts`
 */
import { STEP_MS } from '../src/core/loop';
import {
	createTactics,
	defaultIntruderAi,
	senseIntruder,
	stepTactics
} from '../src/core/mission/tactics';
import { scoreActions } from '../src/core/ai/utility';
import { INTRUDER_BEHAVIOUR } from '../src/core/ai/behaviour';

const ENEMIES = 10;
const STEPS = (60 * 1000) / STEP_MS;
const route = { x: 0, y: 0, z: -9000 };

function run(): number {
	const all = Array.from({ length: ENEMIES }, (_, i) => createTactics(i / ENEMIES));
	const start = performance.now();
	for (let s = 0; s < STEPS; s++) {
		const a = s * 0.002;
		const player = {
			position: { x: Math.sin(a) * 600, y: 0, z: -9000 + Math.cos(a) * 600 },
			orientation: { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) }
		};
		for (let i = 0; i < ENEMIES; i++) {
			const t = all[i]!;
			const intruder = { x: route.x + t.offset.x + i * 50, y: t.offset.y, z: route.z + t.offset.z };
			all[i] = stepTactics(
				t,
				{ route, intruder, player, remaining: 1e5, wait: 700 },
				STEP_MS,
				defaultIntruderAi
			).tactics;
		}
	}
	return (performance.now() - start) / STEPS;
}

run(); // warm the JIT
const perStep = Math.min(run(), run(), run());
const s = senseIntruder(
	{ x: 200, y: 0, z: -9300 },
	{ position: route, orientation: { x: 0, y: 0, z: 0, w: 1 } },
	defaultIntruderAi
);
const N = 200_000;
const t0 = performance.now();
for (let i = 0; i < N; i++) scoreActions(INTRUDER_BEHAVIOUR, { ...s, distance: 100 + (i % 900) });
const perScore = ((performance.now() - t0) / N) * 1000;
console.log(
	`${ENEMIES} enemies, every ${STEP_MS.toFixed(1)} ms step: ${(perStep * 1000).toFixed(1)} µs per step`
);
console.log(`one utility scoring of five actions: ${perScore.toFixed(2)} µs`);
