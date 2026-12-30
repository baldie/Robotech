/**
 * Leaving a world of several (#2434; multiplayer spec sections 6.3 and 7.4):
 * what was the player's goes, what they only had stays. On a real city.
 */
import { describe, expect, it } from 'vitest';
import { DRIVE } from '../drive/drive';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData } from '../net/rules';
import { startRun, type StartStage } from '../net/start';
import * as onFoot from '../onfoot';
import type { Run, RunInput } from '../run';
import {
	createWorld,
	joinWorld,
	leaveWorld,
	seatOf,
	stepWorld,
	withSeat,
	type World
} from './world';

const rules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: false }),
	{ core: { stepGuardian }, view: { gunAim }, foot: onFoot }
);
const start = (...stages: StartStage[]): Run =>
	startRun(rules, { from: 'chase', speed: 150, stages });
const hands = (forward = 0): RunInput => ({
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	foot: () => ({ ...onFoot.STAND_STILL, forward })
});
const pair = (ada: Run): World => joinWorld(createWorld(ada, 'ada'), 'ben', start());
const go = (world: World, n: number, still?: ReadonlySet<string>): World => {
	for (let t = 0; t < n; t++)
		world = stepWorld(world, { ada: hands(1), ben: hands() }, rules, still).world;
	return world;
};

describe('leaving a world (#2434)', () => {
	it('takes the player and their Veritech, and the world goes on for the others', () => {
		const after = leaveWorld(pair(start()), 'ada', rules);
		expect(Object.keys(after.players)).toEqual(['ben']);
		expect(Object.values(after.machines).map((m) => m.owner)).toEqual(['ben']);
		expect(go(after, 3).clock).toBeGreaterThan(after.clock);
	});

	it('the last one out leaves the world as it stands, for whoever comes next', () => {
		const world = createWorld(start(), 'ada');
		const empty = leaveWorld(world, 'ada', rules);
		expect(empty.players).toEqual({});
		expect(go(empty, 3).clock).toBe(world.clock);
		const again = joinWorld(empty, 'cid', start());
		expect(seatOf(again, 'cid').clock).toBe(world.clock);
	});

	it('the car they drove stands where they had it, anybody’s', () => {
		const world = go(pair(start({ kind: 'drive', dying: false })), 60);
		const d = world.players['ada']!.drive!;
		expect(world.cars!.find((c) => c.id === d.id)!.drivenBy).toBe('ada');
		const after = leaveWorld(world, 'ada', rules);
		const car = after.cars!.find((c) => c.id === d.id)!;
		expect(car).toMatchObject({ x: d.x, z: d.z });
		expect(car.drivenBy).toBeUndefined();
		expect(car.seatFree).toBeUndefined();
	});

	it('what they held lies where they were: the disc is not lost with them', () => {
		const world = pair(start({ kind: 'repair', pose: 'stereo', out: null }));
		expect(world.players['ada']!.carries).toBe('tape');
		const at = world.players['ada']!.foot!.position;
		const after = leaveWorld(world, 'ada', rules);
		expect(after.cassette!.phase).toBe('dropped');
		const lying = after.hand!.dropped.find((d) => d.item.kind === 'tape')!;
		expect(Math.hypot(lying.at.x - at.x, lying.at.z - at.z)).toBeLessThan(2);
	});

	it('...and the one in a cockpit, under it', () => {
		const run = start({ kind: 'repair', pose: 'stereo', out: null });
		const after = leaveWorld(pair({ ...run, foot: null, footBefore: null }), 'ada', rules);
		expect(after.hand!.dropped.map((d) => d.item.kind)).toEqual(['tape']);
	});

	it('a car in their Battloid’s hands comes down to the street', () => {
		const world = pair(start());
		const run = seatOf(world, 'ada');
		const parked = rules.drive!.cars[0]!;
		const up = { ...parked, y: parked.y + 9, health: 1, dead: false };
		const { id, x, y, z, heading, health, dead } = up;
		const carrying = withSeat(world, 'ada', {
			...run,
			cars: [{ id, x, y, z, heading, health, dead }],
			mode: { ...run.mode!, carry: { car: id, ms: 0, armed: true } }
		});
		const after = leaveWorld(carrying, 'ada', rules);
		expect(after.cars!.find((c) => c.id === id)!.y).toBeLessThan(parked.y + 1);
	});

	it('a car left in mid-air falls to the street for whoever stays (#3777)', () => {
		const world = go(pair(start({ kind: 'drive', dying: false })), 60);
		const ada = seatOf(world, 'ada');
		const d = ada.drive!;
		// Lift off a hop (rising), at the exact apex (vy = 0), and one tick below the apex (vy = g*dt).
		for (const vy of [0.5, 0, DRIVE.gravity * (STEP_MS / 1000)]) {
			const lifted = withSeat(world, 'ada', {
				...ada,
				drive: { ...d, y: d.y + 1.2, air: true, vy, vz: 12 }
			});
			const left = leaveWorld(lifted, 'ada', rules);
			const end = go(left, 600);
			const car = end.cars!.find((c) => c.id === d.id)!;
			expect(car.y, `vy=${vy}`).toBeCloseTo(d.y, 3);
			expect(car.vy, `vy=${vy}`).toBeUndefined();
		}
	});

	it('a car left in mid-air with a passenger still in it lands cleanly with them (#3777)', () => {
		const world = go(pair(start({ kind: 'drive', dying: false })), 60);
		const ada = seatOf(world, 'ada');
		const ben = seatOf(world, 'ben');
		const d = ada.drive!;
		const aloft = { ...d, y: d.y + 0.34, air: true as const, vy: -10, vx: 0, vz: 0 };
		let riding = withSeat(world, 'ada', { ...ada, drive: aloft });
		riding = withSeat(riding, 'ben', {
			...ben,
			mode: ada.mode,
			foot: ada.foot,
			footBefore: ada.footBefore,
			drive: { ...aloft, seat: 'passenger', drivenBy: 'ada' }
		});
		// While ada is still driving in the air, stepping the world never strips drivenBy from ada's car.
		const mid = go(riding, 1);
		expect(mid.cars!.find((c) => c.id === d.id)!.drivenBy).toBe('ada');
		const left = leaveWorld(riding, 'ada', rules);
		// On the handoff tick, ben still cannot bail out in mid-air.
		const handed = stepWorld(left, { ben: { ...hands(), exit: () => true } }, rules).world;
		expect(handed.players['ben']!.drive).toBeTruthy();
		const end = go(handed, 300);
		const benDrive = end.players['ben']!.drive!;
		expect(benDrive.y).toBeCloseTo(d.y, 3);
		expect(benDrive.air).toBeUndefined();
	});
});

describe('a player who does not step (#2434)', () => {
	it('stands as they are while everybody else’s tick goes by', () => {
		const world = pair(start());
		const after = go(world, 5, new Set(['ada']));
		expect(after.players['ada']).toEqual(world.players['ada']);
		expect(seatOf(after, 'ada').craft).toEqual(seatOf(world, 'ada').craft);
		expect(after.clock).toBeGreaterThan(world.clock);
		expect(seatOf(after, 'ben').craft).not.toEqual(seatOf(world, 'ben').craft);
	});

	it('with nobody to step the world waits', () => {
		const world = pair(start());
		expect(go(world, 5, new Set(['ada', 'ben']))).toBe(world);
	});
});
