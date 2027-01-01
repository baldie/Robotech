// The Cyclone's brake slide (#3587) in a run's rules and its steps: what core/net
// wires up. How it slides is core/drive/brakeSlide's tests.
import { describe, expect, it } from 'vitest';
import {
	BOOT_DROP,
	BRAKE_SLIDE,
	ARM_BLADE,
	DRIVE,
	pickBrakeSlide,
	SKID,
	THROWN,
	standsArmoured,
	WHEELIE
} from '../drive';
import { CHANGE, riding, steps, STILL } from '../earth/armourSkid.checks';
import { slideHands, slideRules, slideTown } from '../earth/brakeSlide.checks';
import { EXPERIMENTS } from '../experiments';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { stepRun, type Run } from '../run';
import { startRun } from './start';

const ON = slideRules(5, '');
const EAST = Math.PI / 2;
const street = (speed: number, rules = ON) => riding(rules, -120, 0, EAST, speed);

describe('the Cyclone’s brake slide in a run (#3587)', () => {
	it('is on by default on Earth, off with ?brakeslide=off, and off the Experimental menu', () => {
		expect(['?brakeslide=on', '', '?brakeslide=off'].map(pickBrakeSlide)).toEqual([
			true,
			true,
			false
		]);
		expect(ON.drive!.tuning).toEqual({
			...DRIVE,
			wheelie: WHEELIE,
			skid: SKID,
			bootDrop: BOOT_DROP,
			slide: BRAKE_SLIDE,
			thrown: THROWN,
			blade: ARM_BLADE
		});
		expect(slideRules(5, '&brakeslide=off').drive!.tuning).not.toHaveProperty('slide');
		expect(EXPERIMENTS.find((e) => e.param === 'brakeslide')).toBeUndefined();
	});

	it('turns bike and rider right round by the hands on the input record, the look with them', () => {
		const from = street(34);
		const end = steps(from, [[60, slideHands()]], ON).at(-1)!.run;
		const { heading } = end.drive!;
		expect(heading - EAST).toBeCloseTo(Math.PI, 1);
		expect(Math.cos(end.foot!.yaw - heading)).toBeCloseTo(1, 6);
		expect(end.drive!.x - from.drive!.x).toBeLessThan(15);
		expect(JSON.parse(JSON.stringify(end.drive))).toEqual(end.drive);
	});

	it('Transform in the middle of it stands up where it is, and the slide is over', () => {
		const mid = steps(street(34), [[25, slideHands()]], ON).at(-1)!.run;
		expect(mid.drive!.slide).toBeDefined();
		const seen = steps(
			mid,
			[
				[1, CHANGE],
				[90, STILL]
			],
			ON
		);
		const end = seen.at(-1)!.run;
		expect(standsArmoured(end.drive)).toBe(true);
		expect(end.drive).not.toHaveProperty('slide');
		expect(Math.hypot(end.drive!.x - mid.drive!.x, end.drive!.z - mid.drive!.z)).toBeLessThan(8);
	});

	it('goes through no wall and no car, wherever in the town it is done', () => {
		const { slid, hit } = slideTown(5, 40);
		expect(slid).toBeGreaterThan(30);
		expect(hit).toBeGreaterThan(0);
	});

	it('goes the very same in a shared world', () => {
		let alone = street(34);
		let world = joinWorld(
			createWorld(alone, SOLO),
			'ben',
			startRun(ON, { from: 'deck', speed: 0, stages: [] })
		);
		let slid = 0;
		for (let t = 0; t < 80; t++) {
			const input = t < 40 ? slideHands() : STILL;
			alone = stepRun(alone, input, ON).run;
			world = stepWorld(world, { [SOLO]: input, ben: STILL }, ON).world;
			world = JSON.parse(JSON.stringify(world)) as typeof world;
			const plain = (r: Run) => JSON.parse(JSON.stringify([r.drive ?? null, r.foot])) as unknown;
			expect(plain(seatOf(world, SOLO)), `tick ${t}`).toEqual(plain(alone));
			if (alone.drive!.slide) slid++;
		}
		expect(slid).toBeGreaterThan(30);
	});
});
