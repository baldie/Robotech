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
import { cityProxies } from '../src/core/city/biome';
import { cityLayout } from '../src/core/city/layout';
import { createHealth } from '../src/core/combat/damage';
import type { Lead } from '../src/core/guide/lead';
import { chosen } from '../src/core/foes/targets';
import { awareOf, roamRules, roamWorld, startRoam, stepRoam } from '../src/core/guide/roam';
import { ALERT } from '../src/core/guide/alert';
import { nudged, UNSTICK, watchStuck } from '../src/core/foes/unstick';
import { CASSETTE, stepHeld, transfix } from '../src/core/cassette/cassette';
import { roofTops, songRoute } from '../src/core/cassette/songRun';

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

// The city intruder at large (#411): ten of them roaming Macross City, shooting
// it up and stalking a pilot who walks the boulevard, every fixed step.
const layout = cityLayout(7);
const roamed0 = roamWorld(layout, cityProxies(layout));
const loose = roamRules(roamed0);
// Hearing and spotting (#449): the same, with their eyes and ears on, and the pilot loud.
const hearing = roamRules(roamed0, undefined, null, ALERT);
const boulevard = layout.streets.find((street) => street.median > 0)!.at;
function roam(
	rules = loose,
	loud = false,
	machine = false,
	watch = false
): { perStep: number; shots: number } {
	let shots = 0;
	const all: Lead[] = Array.from({ length: ENEMIES }, (_, i) => {
		const at = { x: -900 + i * 180, y: 50, z: boulevard };
		return startRoam(
			{
				travelled: 0,
				position: at,
				before: at,
				orientation: { x: 0, y: 0, z: 0, w: 1 },
				moving: true,
				health: createHealth('leader')
			},
			rules
		);
	});
	const start = performance.now();
	for (let s = 0; s < STEPS; s++) {
		const pilot = { x: -600 + s * 0.05, y: 0, z: boulevard + 22 };
		for (let i = 0; i < ENEMIES; i++) {
			const quarry = {
				// A Battloid striding down the boulevard instead (#585): they charge it.
				position: machine ? { ...pilot, y: 9 } : pilot,
				afoot: !machine,
				forward: machine ? { x: 1, y: 0, z: 0 } : null,
				...(loud ? { noise: [{ at: pilot, reach: 600 }] } : {})
			};
			// The stuck watchdog (#1104), as run.ts wraps each roaming foe's step.
			const lead = watch
				? watchStuck(
						all[i]!,
						{
							roam: rules.world,
							world: rules.world.occluders,
							kind: 'queadluun',
							stand: 0,
							quarry
						},
						UNSTICK,
						STEP_MS,
						i
					).lead
				: all[i]!;
			const step = stepRoam(lead, rules, quarry, STEP_MS);
			all[i] = watch ? nudged(step.lead, UNSTICK, STEP_MS) : step.lead;
			shots += step.shots.length;
		}
	}
	return { perStep: (performance.now() - start) / STEPS, shots };
}
roam(); // warm the JIT
const roamed = [roam(), roam(), roam()].sort((a, b) => a.perStep - b.perStep)[0]!;
console.log(
	`${ENEMIES} city intruders at large, every step: ${(roamed.perStep * 1000).toFixed(1)} µs per step (${roamed.shots} rounds a minute between them)`
);
roam(loose, false, false, true);
const watched = [
	roam(loose, false, false, true),
	roam(loose, false, false, true),
	roam(loose, false, false, true)
].sort((a, b) => a.perStep - b.perStep)[0]!;
console.log(
	`${ENEMIES} city intruders at large, with the stuck watchdog (#1104): ${(watched.perStep * 1000).toFixed(1)} µs per step`
);
roam(hearing, true);
const heard = [roam(hearing, true), roam(hearing, true), roam(hearing, true)].sort(
	(a, b) => a.perStep - b.perStep
)[0]!;
console.log(
	`${ENEMIES} city intruders at large, hearing and looking (#449): ${(heard.perStep * 1000).toFixed(1)} µs per step`
);
roam(hearing, true, true);
const charged = [
	roam(hearing, true, true),
	roam(hearing, true, true),
	roam(hearing, true, true)
].sort((a, b) => a.perStep - b.perStep)[0]!;
console.log(
	`${ENEMIES} city intruders charging a Veritech (#585): ${(charged.perStep * 1000).toFixed(1)} µs per step (${charged.shots} rounds a minute between them)`
);

// Eight players to go for (#3031, core/foes/targets): the same ten, each looking and
// listening for up to four Veritechs spread along the boulevard, choosing, then stepping after its own.
function hunting(players: number): { perStep: number; choosing: number; after: number } {
	let all: readonly (Lead | null)[] = Array.from({ length: ENEMIES }, (_, i) => {
		const at = { x: -900 + i * 180, y: 50, z: boulevard };
		const lead: Lead = {
			travelled: 0,
			position: at,
			before: at,
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			moving: true,
			health: createHealth('leader')
		};
		return startRoam(lead, hearing, i);
	});
	let choosing = 0;
	const start = performance.now();
	for (let s = 0; s < STEPS; s++) {
		const prey = Array.from({ length: players }, (_, p) => {
			const position = { x: -800 + p * 220 + s * 0.05, y: 9, z: boulevard + 22 };
			const noise = [{ at: position, reach: 260 }];
			return {
				id: `p${p}`,
				quarry: { position, afoot: false, forward: { x: 1, y: 0, z: 0 }, noise }
			};
		});
		const t0 = performance.now();
		all = chosen(all, {
			prey,
			clock: s * STEP_MS,
			dtMs: STEP_MS,
			sense: (foe, _, quarry, was) =>
				awareOf({ ...foe, roam: { ...foe.roam!, alert: was } }, hearing, quarry, STEP_MS, (t) => t)
					?.alert ?? was
		});
		choosing += performance.now() - t0;
		all = all.map((foe) => {
			const { quarry } = prey.find((p) => p.id === foe!.hunt!.after)!;
			return stepRoam(foe!, hearing, quarry, STEP_MS).lead;
		});
	}
	return {
		perStep: (performance.now() - start) / STEPS,
		choosing: choosing / STEPS,
		after: new Set(all.map((f) => f!.hunt!.after)).size
	};
}
hunting(8);
for (const players of [1, 8]) {
	const best = [hunting(players), hunting(players), hunting(players)].sort(
		(a, b) => a.perStep - b.perStep
	)[0]!;
	console.log(
		`${ENEMIES} city intruders with ${players} to go for (#3031): ${(best.perStep * 1000).toFixed(1)} µs per step, ${(best.choosing * 1000).toFixed(1)} of it choosing (${best.after} hunted at the end)`
	);
}

// Drawn by the song (#892): ten battle pods each find their way down the
// streets to the stereo once (core/cassette/songRun), then run it, every step.
const roofs = roofTops(layout.buildings);
const shopAt = { x: roamed0.xs[Math.floor(roamed0.xs.length / 2)]! + 6, y: 13, z: boulevard - 8 };
const corners = roamed0.xs.flatMap((x) => roamed0.zs.map((z) => ({ x, y: 13, z })));
const pods: Lead[] = Array.from({ length: ENEMIES }, (_, i) => {
	const at = corners[(i * 37) % corners.length]!;
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: true,
		health: createHealth('grunt'),
		walker: { stand: 13, grounded: true, stride: 0, hopMs: 9000 }
	};
});
function songRun(): { perRoute: number; perStep: number } {
	const REPS = 50;
	const t0 = performance.now();
	for (let k = 0; k < REPS; k++)
		for (const p of pods) songRoute(roamed0, p.position, shopAt, roofs);
	const perRoute = (performance.now() - t0) / (ENEMIES * REPS);
	let held = pods.map((p) =>
		transfix(p, shopAt, roofs, CASSETTE, songRoute(roamed0, p.position, shopAt, roofs))
	);
	const t1 = performance.now();
	for (let s = 0; s < STEPS; s++) held = held.map((h) => stepHeld(h, shopAt, STEP_MS));
	return { perRoute, perStep: (performance.now() - t1) / STEPS };
}
songRun(); // warm the JIT
const sung = [songRun(), songRun(), songRun()].sort((a, b) => a.perStep - b.perStep)[0]!;
console.log(
	`${ENEMIES} pods drawn by the song (#892): ${(sung.perRoute * 1000).toFixed(0)} µs to route each, once; running, ${(sung.perStep * 1000).toFixed(1)} µs per step`
);
