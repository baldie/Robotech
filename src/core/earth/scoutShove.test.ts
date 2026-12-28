import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { stepRun, type Run, type RunInput } from '../run';
import { grown, inside, OPEN_GROUND, planShape, rectShape, type Spot } from './openGround';
import { SCOUT, scoutAt, scoutsApart, stepScout, type Scout } from './scout';
import { apart, at, dataOf, townOf } from './scout.checks';

const SEEDS = [5, 1, 42];
const DT = STEP_MS / 1000;
const SHOVE = SCOUT.apart.give * DT;
/** Every way round, a sixteenth at a time. */
const WAYS = Array.from({ length: 16 }, (_, k) => (k / 16) * 2 * Math.PI);

/** `seed`'s town: what stands in it as a Scout goes round it, and the tight spots by that. */
function tight(seed: number) {
	const { world, ground } = townOf(seed);
	const { body } = OPEN_GROUND;
	const rects = ground.standing.filter((s) => !s.plan).map((s) => grown(s, body));
	const solid = ground.standing.map((s) =>
		s.plan ? planShape(s.plan, body) : rectShape(grown(s, body))
	);
	const clear = (p: Spot) => !solid.some((s) => inside(s, p)) && apart(ground.out(p), p) === 0;
	// In a notch, where a side of one crosses a side of another: clear by both, and into one or the other nearly any way it goes.
	const notches = rects.flatMap((a, i) =>
		rects.flatMap((b, j) =>
			i === j
				? []
				: [a.x0, a.x1].flatMap((x) =>
						[b.z0, b.z1]
							.map((z) => ({ x, z }))
							.filter((p) => p.z > a.z0 && p.z < a.z1 && p.x > b.x0 && p.x < b.x1 && clear(p))
					)
		)
	);
	// ...and halfway along a side of each trunk alone.
	const trunks = ground.standing
		.filter((s) => !s.plan && s.building === undefined && s.x1 - s.x0 < 1.5 && s.z1 - s.z0 < 1.5)
		.map((s) => ({ x: grown(s, body).x0, z: (s.z0 + s.z1) / 2 }))
		.filter(clear);
	return { world, solid, notches, trunks };
}
const put = (s: Scout, { x, z }: Spot): Scout => ({ ...s, position: { ...s.position, x, z } });

describe('a Scout in a tight spot (#3554)', () => {
	it.each(SEEDS)('is shoved no further than the shove, and into nothing (seed %i)', (seed) => {
		const { world, solid, notches, trunks } = tight(seed);
		expect(notches.length, 'notches').toBeGreaterThan(3);
		expect(trunks.length, 'trunks').toBeGreaterThan(3);
		const [a, b] = [scoutAt(world, { x: -60, z: 0 }, 0, 1), scoutAt(world, { x: -60, z: 9 }, 0, 2)];
		for (const p of [...notches, ...trunks])
			for (const w of WAYS) {
				const by = { x: p.x - Math.sin(w) * 2, z: p.z - Math.cos(w) * 2 };
				const [shoved] = scoutsApart([put(a, p), put(b, by)], world, STEP_MS);
				const where = `${p.x}, ${p.z} shoved ${w}`;
				expect(apart(shoved!.position, p), where).toBeLessThan(SHOVE + 1e-6);
				expect(
					solid.some((s) => inside(s, shoved!.position)),
					where
				).toBe(false);
			}
	});

	it.each(SEEDS)('walks no further than its pace, and into nothing (seed %i)', (seed) => {
		const { world, solid, notches, trunks } = tight(seed);
		const scout = scoutAt(world, { x: -60, z: 0 }, 0);
		for (const p of [...notches, ...trunks])
			for (const heading of WAYS) {
				const quarry = at(p.x + Math.sin(heading) * 9, p.z + Math.cos(heading) * 9);
				const was = {
					...put(scout, p),
					heading,
					speed: SCOUT.speed.chase,
					// It knows its way: straight on, as one shoved off it has it.
					mind: { ...scout.mind, way: [quarry], thinkMs: 1000 }
				};
				const { position } = stepScout(was, null, world, STEP_MS).scout;
				const where = `${p.x}, ${p.z} going ${heading}`;
				expect(apart(position, p), where).toBeLessThan(SCOUT.speed.chase * DT + 1e-6);
				expect(
					solid.some((s) => inside(s, position)),
					where
				).toBe(false);
			}
	});

	it('gets round the corner of a trunk it is up against, and does not stop at it', () => {
		const { world, trunks } = tight(5);
		const scout = scoutAt(world, { x: -60, z: 0 }, 0);
		const { body, clear } = OPEN_GROUND;
		let round = 0;
		for (const p of trunks) {
			// Just short of the corner of the side it is on, its way past the other side of that.
			const side = { x: p.x, z: p.z + body - 0.1 };
			const to = { x: p.x + 6, z: p.z + body + 0.4 + clear };
			const { ground } = townOf(5);
			if (apart(ground.free(to), to) > 0 || !ground.straight({ x: p.x - 0.2, z: to.z }, to))
				continue;
			let s: Scout = {
				...put(scout, side),
				heading: Math.PI / 2,
				mind: { ...scout.mind, way: [to], thinkMs: 1e6 }
			};
			for (let k = 0; k < 240; k++) s = stepScout(s, null, world, STEP_MS).scout;
			expect(apart(s.position, to), `at ${p.x}, ${p.z}`).toBeLessThan(2);
			round++;
		}
		expect(round).toBeGreaterThan(2);
	});
});

const STILL_INPUT: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL,
	fire: () => false
};

describe('two Scouts at a narrow opening (#3618)', () => {
	it.each([
		{
			name: 'development-01/choke-stand/n3l0 (3 Scouts, wide 5.92 m)',
			seed: 1315271014,
			player: { x: -99.81, z: -26.16 },
			starts: [
				{ x: -99.81, z: -34.16, heading: 0 },
				{ x: -99.81, z: -38.16, heading: 0 },
				{ x: -95.81, z: -38.16, heading: -0.32 }
			]
		},
		{
			name: 'development-02/choke-stand/n5l0 (5 Scouts, wide 7.51 m)',
			seed: 742573051,
			player: { x: -91.36, z: -54.11 },
			starts: [
				{ x: -83.36, z: -54.11, heading: -1.57 },
				{ x: -83.36, z: -58.11, heading: -1.11 },
				{ x: -83.36, z: -50.11, heading: -2.03 },
				{ x: -79.36, z: -54.11, heading: -1.57 },
				{ x: -79.36, z: -58.11, heading: -1.25 }
			]
		}
	])('all get through without wedging: $name', ({ seed, player, starts }) => {
		const { world } = townOf(seed);
		let scouts: readonly Scout[] = starts.map((p, k) => scoutAt(world, p, p.heading, k + 1));
		const quarry = { position: at(player.x, player.z), afoot: true };
		const reached = new Set<number>();
		for (let t = 0; t < 1800; t++) {
			const stepped = scouts.map((s) => stepScout(s, quarry, world, STEP_MS).scout);
			scouts = scoutsApart(stepped, world, STEP_MS);
			for (const s of scouts)
				if (apart(s.position, player) <= SCOUT.claw.reach + 0.5) reached.add(s.id);
			if (reached.size === starts.length) break;
		}
		expect(reached.size, `only ${[...reached].join(',')} got through`).toBe(starts.length);
	});

	it('get through a narrow opening in a real Earth run (stepRun) without wedging', () => {
		const seed = 1315271014;
		const { sim } = townOf(seed);
		const data = dataOf(seed);
		const rules = buildCityRules(
			data,
			{ core: { stepGuardian }, view: { gunAim }, foot: onFoot },
			{ sim }
		);
		const world = rules.scouts!.world;
		// The two trailing Scouts that wedged at (-100, -36) while the player stood past the opening.
		const scouts = [
			scoutAt(world, { x: -99.81, z: -38.16 }, 0, 2),
			scoutAt(world, { x: -95.81, z: -38.16 }, -0.32, 3)
		];
		const started = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		let run: Run = {
			...placePilot(started, rules, at(-99.81, -26.16), Math.PI),
			scouts
		};
		let struck = false;
		for (let t = 0; t < 900; t++) {
			const step = stepRun(run, STILL_INPUT, rules);
			run = step.run;
			if (run.scouts!.some((s) => s.claw !== null)) {
				struck = true;
				break;
			}
		}
		expect(struck, 'neither wedged Scout reached the player through the opening').toBe(true);
	});
});
