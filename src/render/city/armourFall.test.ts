/**
 * The Cyclone's armour destroyed (#4089), from the run as core leaves it: thrown, down on its
 * knees on whatever is under it by the time the picture stops, and nothing of it left after.
 */
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { MIA_TIMELINE, miaFxClock } from '../../core/death/death';
import {
	besides,
	armoured,
	go,
	layoutOf,
	over,
	play,
	roofKind,
	rulesOf,
	STILL
} from '../../core/earth/armourJump.checks';
import { length, sub, type Vec3 } from '../../core/math';
import { applyHit, stepRun, type Run, type RunInput } from '../../core/run';
import { createArmourFall, landsIn, NOT_FELL, pickArmourFall } from './armourFall';
import { createRiderRig, RAND, type RiderRig } from './armouredRiderMoves';
import { createArmourLook, type ArmourLook } from './cycloneArmour';
import type { StancePose } from './cycloneStance';
import { createRandModel, loadRand, RAND_URL } from './randModel';

const rules = rulesOf(5);
const OPEN = { x: 270, z: 0 };
const start = (y = 0) => armoured(rules, OPEN.x, OPEN.z, 0, y);
const JOINTS = [
	'hips',
	'chest',
	'head',
	'foot_L',
	'foot_R',
	'lower_leg_L',
	'lower_leg_R',
	'hand_L',
	'hand_R'
];
const FROM = { front: [0, 3], back: [0, -3], left: [-3, 0], right: [3, 0] } as const;

/** The blow that ends it, through the one damage path, from `off` its middle. */
const killed = (run: Run, [x, z]: readonly [number, number] = FROM.front): Run => {
	const drive = { ...run.drive!, health: 1 };
	const source = { x: drive.x + x, y: drive.y, z: drive.z + z };
	const hit = { victim: { kind: 'pilot' as const }, damage: 1, source };
	const dead = applyHit({ ...run, drive }, hit, rules).run;
	expect(dead.death.mia).toBeTruthy();
	return dead;
};
const airborne = (y: number): Run => {
	const run = start(y);
	return { ...run, drive: { ...run.drive!, air: true }, foot: { ...run.foot!, grounded: false } };
};

describe('the armour lost with its rider in it (#4089)', () => {
	const scene = new Scene(new NullEngine());
	let rig: RiderRig;
	beforeAll(async () => {
		await loadInBabylon(`public${RAND_URL}`);
		const data = `data:;base64,${readFileSync(`public${RAND_URL}`).toString('base64')}`;
		const model = createRandModel(scene, await loadRand(scene, data));
		const sole = { toe: 0.44, heel: 0.24 };
		rig = createRiderRig(model, RAND, { gun: 'L', launchers: false, sole });
	});
	afterAll(() => scene.getEngine().dispose());
	const at = (name: string, pose: StancePose): Vec3 => rig.stance.place(name, pose);

	/** `run` played on `ticks`, killed, and drawn a frame at a time till the picture has long stopped. */
	const lost = (
		run: Run,
		from = FROM.front as readonly [number, number],
		ticks = 5,
		input: RunInput = STILL
	) => {
		const [falls, look] = [createArmourFall(), createArmourLook()];
		const drawn: { look: ArmourLook; body: number; y: number }[] = [];
		const see = (now: Run, clock: number) => {
			const { body } = falls.at(now, rules, clock);
			const alive = look(now.drive!, now.foot!, clock);
			drawn.push({ look: falls.look(now.drive!.id, alive)!, body, y: now.drive!.y - body });
		};
		let now = run;
		for (const step of play(rules, run, ticks, input)) see((now = step.run), now.clock);
		const alive = drawn.length;
		let dead = killed(now, from);
		for (let t = 0; t < 120; t++) {
			see(dead, miaFxClock(dead.death, dead.clock));
			dead = stepRun(dead, STILL, rules).run;
		}
		return { drawn: drawn.slice(alive - 1), falls, dead, high: now.drive!.y };
	};
	const checkKnelt = ({ look }: { look: ArmourLook }, it: string) => {
		const pose = look.stance!;
		expect([look.k, look.fell, pose.fall!.knees, pose.fall!.bow], it).toEqual([1, 1, 1, 1]);
		for (const side of ['L', 'R']) {
			const knee = at(`lower_leg_${side}`, pose);
			expect(knee.y, it).toBeGreaterThan(0.05);
			expect(knee.y, it).toBeLessThan(0.3);
			expect(at(`foot_${side}`, pose).z, it).toBeLessThan(knee.z);
			expect(at(`hand_${side}`, pose).y, it).toBeGreaterThan(0.05);
		}
		expect(at('hips', pose).y, it).toBeLessThan(0.65);
		expect(at('head', pose).z, it).toBeGreaterThan(at('hips', pose).z + 0.15);
	};
	/** The furthest any joint goes in a frame (m). */
	const jump = (drawn: readonly { look: ArmourLook; y: number }[]) => {
		const spots = drawn.map(({ look, y }) =>
			JOINTS.map((n) => {
				const p = at(n, look.stance!);
				return { ...p, y: p.y + y };
			})
		);
		return Math.max(
			...spots.slice(1).flatMap((s, i) => s.map((p, j) => length(sub(p, spots[i]![j]!))))
		);
	};

	it('is on unless the link says off', () => {
		expect(['', '?armourfall=off'].map(pickArmourFall)).toEqual([true, false]);
	});

	it('is on its knees and still by the time the picture stops, whatever it was doing', () => {
		const ways = {
			stood: lost(start()),
			ran: lost(start(), FROM.left, 60, go({ forward: 1 })),
			glided: lost(start(), FROM.back, 60, go({ forward: 1, sprint: true })),
			strafed: lost(start(), FROM.right, 60, go({ right: 1, sprint: true }))
		};
		for (const [it, { drawn }] of Object.entries(ways)) {
			const stops = Math.ceil(MIA_TIMELINE.slowMs / (1000 / 60)) + 1;
			checkKnelt(drawn[stops]!, it);
			expect(drawn.at(-1)!.look, it).toEqual(drawn[stops]!.look);
			expect(jump(drawn), it).toBeLessThan(0.25);
		}
	});

	it('is thrown away from the blow first, a boot out to catch it', () => {
		const WAY = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] } as const;
		for (const from of ['front', 'back', 'left', 'right'] as const) {
			const { drawn } = lost(start(), FROM[from]);
			const [x, z] = WAY[from];
			const by = sub(at('head', drawn[13]!.look.stance!), at('head', drawn[0]!.look.stance!));
			expect(by.x * x + by.z * z, from).toBeGreaterThan(0.15);
			expect(drawn[13]!.look.stance!.moves!.boot.out, from).toBeGreaterThan(0.9);
		}
	});

	it('comes down from a jump onto the ground, and onto a roof under it', () => {
		for (const y of [0.4, 2.4, 13]) {
			const { drawn, high } = lost(airborne(y), FROM.front, 1);
			checkKnelt(drawn.at(-1)!, `${y} m up`);
			expect(high).toBeGreaterThan(0.2);
			expect(drawn.at(-1)!.y).toBeCloseTo(0, 2);
			for (const [i, d] of drawn.slice(2).entries())
				expect(d.y).toBeLessThanOrEqual(drawn[i + 1]!.y);
			expect(landsIn(high)).toBeLessThan(MIA_TIMELINE.slowMs * 0.65);
		}
		const b = layoutOf(5).buildings.find(
			(b) => !b.prefab && roofKind(b) === 'flat' && besides(5, b).length
		)!;
		const [x, z] = [(b.lot.x0 + b.lot.x1) / 2, (b.lot.z0 + b.lot.z1) / 2];
		const top = b.parts.at(-1)!.y1;
		const up = armoured(rules, x, z, 0, top + 3);
		const { drawn } = lost({ ...up, drive: { ...up.drive!, air: true } }, FROM.front, 1);
		expect(over(b, { x, z })).toBe(true);
		expect(drawn.at(-1)!.y).toBeGreaterThan(top - 0.3);
		expect(drawn.at(-1)!.y).toBeLessThan(top + 1);
	});

	it('finishes a change it was more than half through, and leaves a motorcycle as it was', () => {
		const part = (k: number) => {
			const run = start();
			const drive = { ...run.drive!, armour: { ...run.drive!.armour!, k } };
			const dead = killed({ ...run, drive });
			const falls = createArmourFall();
			const alive = { k, stance: null };
			falls.look(drive.id, alive);
			const fell = falls.at(dead, rules, dead.clock + 1000);
			return { fell, look: falls.look(drive.id, alive), alive };
		};
		checkKnelt({ look: part(0.7).look! }, 'part changed');
		const bike = part(0.2);
		expect(bike.fell).toBe(NOT_FELL);
		expect(bike.look).toBe(bike.alive);
		// Lost with nobody on it, there is no armour to go down.
		const { drive: _, ...left } = killed(start());
		void _;
		expect(createArmourFall().at(left as Run, rules, left.clock)).toBe(NOT_FELL);
	});

	it('is whole again as soon as the run is', () => {
		const { falls, dead } = lost(start());
		const again = start();
		expect(falls.at(again, rules, again.clock)).toBe(NOT_FELL);
		const alive = createArmourLook()(again.drive!, again.foot!, again.clock)!;
		expect(falls.look(again.drive!.id, alive)).toBe(alive);
		expect(alive.fell).toBeUndefined();
		expect(dead.death.mia).toBeTruthy();
	});
});
