// The Invid after one player in the Alpha Fighter while another is on the ground (#4364),
// as a shared world steps them: some stay down for whoever is there, and what each of them
// does lands on the player it did it to, whoever's step moved the world.
import { describe, expect, it } from 'vitest';
import {
	aloft,
	cloud,
	gap,
	isUp,
	over,
	plan,
	rules,
	scout,
	trooper,
	ups
} from '../earth/airHunt.checks';
import { jetOf } from '../earth/alphaFlight.checks';
import type { Scout } from '../earth/scout';
import type { Vec3 } from '../math';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { createWorld, joinWorld, seatOf, stepWorld, type World } from '../players/world';
import type { RunStep } from '../run';
import { jsonUnsafe, throughJson } from './json.checks';
import { startRun } from './start';

const UP = { x: 0, y: 150, z: -300 };
const ground = { x: 0, y: 0, z: -420 };
const level = hands({
	intent: () => ({ pitch: 0, yaw: 0.35, roll: 0, throttle: 0.1, boost: false })
});

/** Ada in the jet and Ben on his feet on the sand, `first` the one whose step moves the world. */
function two(scouts: readonly Scout[], first: 'ada' | 'ben', at: Vec3 = UP): World {
	const ada = over(at, scouts, 0, 60);
	const stood = placePilot(
		startRun(rules, { from: 'deck', speed: 0, stages: [] }),
		rules,
		ground,
		0
	);
	const ben = { ...stood, scouts, alphaHangar: ada.alphaHangar! };
	return first === 'ada'
		? joinWorld(createWorld(ada, 'ada'), 'ben', ben)
		: joinWorld(createWorld(ben, 'ben'), 'ada', ada);
}
function play(
	world: World,
	seconds: number,
	each: (steps: Readonly<Record<string, RunStep>>, world: World) => World | void = () => {}
): World {
	for (let t = 0; t < seconds * 60; t++) {
		const out = stepWorld(world, { ada: level, ben: hands() }, rules);
		world = each(out.steps, out.world) ?? out.world;
	}
	return world;
}
/** Nobody is lost of it: both whole again. */
const whole = (world: World): World => {
	const { jet } = world.alphaHangar!;
	const players = { ...world.players };
	for (const id of Object.keys(players)) {
		const { pilotHurt: _, ...rest } = players[id]!;
		void _;
		players[id] = { ...rest, mia: null };
	}
	return {
		...world,
		players,
		alphaHangar: { ...world.alphaHangar!, ...(jet ? { jet: { ...jet, harm: 0 } } : {}) }
	};
};

describe('one in the jet and one on the ground (#4364)', () => {
	for (const first of ['ada', 'ben'] as const)
		it(`some of the wave stays down for whoever is there, ${first}'s step moving the world`, () => {
			const far = cloud(9, { x: -20, z: -470 });
			const end = play(two(far, first), 7, (_, w) => whole(w));
			const all = ups(seatOf(end, 'ada'));
			const up = all.filter(isUp);
			const down = all.filter((s) => !isUp(s));
			expect(up.length).toBeGreaterThanOrEqual(5);
			expect(down.length).toBeGreaterThanOrEqual(3);
			// They are after Ben, not stood about under the jet.
			const ben = end.players['ben']!.foot!.position;
			for (const s of down) expect(plan(s.position, ben), `${s.id}`).toBeLessThan(75);
			expect(down.some((s) => s.alert.sees)).toBe(true);
		}, 30_000);

	for (const first of ['ada', 'ben'] as const)
		it(`a claw in the air hurts the jet and nobody else, ${first}'s step moving the world`, () => {
			const near = [1, 2, 4, 5].map((id) =>
				aloft(scout(id, { x: 0, z: -400 }), { x: id * 12 - 36, y: 150, z: -360 })
			);
			let clawed = 0;
			play(two(near, first), 10, (steps, w) => {
				if (steps['ada']?.alphaFlight?.hurt) clawed++;
				expect(w.players['ben']!.pilotHurt?.damage ?? 0).toBe(0);
				return whole(w);
			});
			expect(clawed).toBeGreaterThan(0);
		}, 30_000);

	it('a claw on the ground hurts whoever is on foot there, and not the jet', () => {
		// The third of every three keeps to the ground.
		const near = [3, 6].map((id) => scout(id, { x: id * 3 - 12, z: ground.z - 9 }));
		let hurt = 0;
		play(two(near, 'ada'), 8, (steps, w) => {
			if ((w.players['ben']!.pilotHurt?.damage ?? 0) > 0 && steps['ben']?.death?.pilot) hurt++;
			expect(w.alphaHangar!.jet?.harm ?? 0).toBe(0);
			return whole(w);
		});
		expect(hurt).toBeGreaterThan(0);
	}, 30_000);

	it('a Shock Trooper’s discs find the jet when it is not the one whose step moves the world', () => {
		const t = aloft(trooper(1, { x: 0, z: -420 }), { x: 60, y: 150, z: -240 });
		let hurt = 0;
		play(two([t], 'ben'), 14, (steps, w) => {
			if (steps['ada']?.alphaFlight?.hurt) hurt++;
			return whole(w);
		});
		expect(hurt).toBeGreaterThan(0);
	}, 30_000);

	it('one on the wing is plain data, the same after a round trip', () => {
		const all = [...cloud(3), aloft(trooper(7, { x: 0, z: -420 }), { x: 40, y: 150, z: -250 })];
		let world = play(two(all, 'ada'), 4, (_, w) => whole(w));
		expect(world.scouts!.filter((s) => s.wing?.phase === 'hunt').length).toBeGreaterThan(1);
		let wired = throughJson(world);
		expect(jsonUnsafe(world.scouts)).toEqual([]);
		expect(jsonUnsafe(world.discs)).toEqual([]);
		world = play(world, 1);
		wired = play(wired, 1);
		expect(throughJson(wired.scouts)).toEqual(throughJson(world.scouts));
		expect(gap(seatOf(world, 'ada').craft.position, seatOf(wired, 'ada').craft.position)).toBe(0);
		expect(jetOf(seatOf(world, 'ada'))!.harm).toBe(jetOf(seatOf(wired, 'ada'))!.harm);
	}, 30_000);
});
