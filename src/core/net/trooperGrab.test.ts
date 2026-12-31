// A Shock Trooper's grab (#4073) off the input record, and in a shared world: what core/net
// carries of it. How it goes is core/earth/trooperGrab's tests.
import { describe, expect, it } from 'vitest';
import {
	facing,
	grabOf,
	grabRules as rules,
	howOf,
	press,
	STILL,
	taken
} from '../earth/trooperGrab.checks';
import { lyingOn } from '../onfoot/tossed';
import { hands } from '../players/hands.checks';
import { createWorld, joinWorld, leaveWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run } from '../run';
import { createLatch, latch, replayInput, sampleInput } from './input';
import { othersIn } from './mp/sharedPoses';
import { startRun } from './start';
import { viewOf } from './view';

const READS = { stick: true, skip: false };
const joined = (run: Run) =>
	joinWorld(createWorld(run, SOLO), 'ben', startRun(rules, { from: 'deck', speed: 0, stages: [] }));

describe('breaking out of a Shock Trooper’s claw (#4073)', () => {
	it('is presses off the input record, each once, over the wire as at home', () => {
		let home = taken();
		let away = home;
		const pending = createLatch();
		let freed = 0;
		for (let t = 0; t < 120; t++) {
			const device = t % 8 === 0 ? press : STILL;
			const record = JSON.parse(JSON.stringify(sampleInput(device, t, READS)));
			latch(pending, record);
			away = stepRun(away, replayInput(pending, record), rules).run;
			home = stepRun(home, device, rules).run;
			expect(away.foot, `tick ${t}`).toEqual(home.foot);
			if (howOf(away) === 'dropped') freed++;
		}
		expect(freed).toBeGreaterThan(5);
	});

	it('goes the very same in a shared world, and a friend sees them held up, thrown and lying there', () => {
		let alone = facing(4);
		let world = joined(alone);
		const roster = [{ id: 1, player: SOLO }];
		const stances: (string | undefined)[] = [];
		for (let t = 0; t < 420; t++) {
			alone = stepRun(alone, STILL, rules).run;
			world = stepWorld(world, { [SOLO]: STILL, ben: STILL }, rules).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			expect(seatOf(world, SOLO).foot, `tick ${t}`).toEqual(alone.foot);
			const [other] = othersIn(viewOf(world, 'ben', rules), roster, t, rules);
			const { stance } = other!.pose;
			const lies = lyingOn(alone.foot!.tossed);
			if (lies) expect(stance, `tick ${t}`).toBe(lies);
			else expect(['back', 'front']).not.toContain(stance);
			stances.push(stance);
		}
		expect(stances.filter((s) => s === 'air').length).toBeGreaterThan(150);
		expect(stances.filter((s) => s === 'back').length).toBeGreaterThan(50);
		expect(stances.at(-1), 'up again').toBeUndefined();
	});

	it('is let go when who it had leaves, and nobody else is taken for them', () => {
		let world = joined(taken());
		expect(grabOf(seatOf(world, SOLO))?.phase).toBe('hold');
		world = leaveWorld(world, SOLO, rules);
		for (let t = 0; t < 30; t++) world = stepWorld(world, { ben: hands() }, rules).world;
		expect(grabOf(seatOf(world, 'ben'))).toBeUndefined();
		expect(howOf(seatOf(world, 'ben'))).toBeUndefined();
	});
});
