import { describe, expect, it } from 'vitest';
import { DEATH } from '../death/death';
import type { RoamShot } from '../guide/roam';
import type { Vec3 } from '../math';
import type { Ear } from './intruder';
import {
	crackVoice,
	NEAR_MISS,
	NEAR_MISS_IDLE,
	pickNearMiss,
	stepNearMiss,
	type NearMiss,
	type NearMissState,
	type Passed
} from './nearMiss';

const STEP = 1000 / 60;
const shot = (from: Vec3, to: Vec3, more: Partial<RoamShot> = {}): RoamShot => ({
	from,
	to,
	// The guns' own speed (guide/roam `roundSpeed`).
	travelMs: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / 1.1,
	lands: 'none',
	kind: 'pulse',
	...more
});
/** A round down the street from +Z, `x` to the pilot's right at ear height. */
const by = (x: number, more: Partial<RoamShot> = {}) =>
	shot({ x, y: 1.6, z: 110 }, { x, y: 1.6, z: -110 }, more);
const PILOT: Passed = { body: 'pilot', at: { x: 0, y: 0, z: 0 } };
const MACHINE: Passed = { body: 'machine', at: { x: 0, y: 1.6, z: 0 } };

/** Steps on with `volleys[tick]` fired; what cracked, and on which tick. */
function play(
	volleys: Readonly<Record<number, readonly RoamShot[]>>,
	who: (tick: number) => Passed | null = () => PILOT,
	ticks = 60
) {
	let state: NearMissState = NEAR_MISS_IDLE;
	const heard: { tick: number; miss: NearMiss }[] = [];
	for (let tick = 0; tick < ticks; tick++) {
		const next = stepNearMiss(state, volleys[tick] ?? [], who(tick), DEATH, STEP);
		state = next.state;
		if (next.miss) heard.push({ tick, miss: next.miss });
	}
	return { heard, state };
}

describe('a round going by (#3130)', () => {
	it('cracks once, as it is level with the pilot, not as it is fired', () => {
		const { heard, state } = play({ 0: [by(3)] });
		expect(heard).toHaveLength(1);
		// 110 m at 1100 m/s: 100 ms.
		expect(heard[0]!.tick).toBe(5);
		expect(heard[0]!.miss.offset.x).toBeCloseTo(3);
		expect(heard[0]!.miss.along.z).toBeCloseTo(-1);
		expect(state.rounds).toEqual([]);
	});

	it('is silent wide of them, and carries further round the Veritech', () => {
		expect(play({ 0: [by(NEAR_MISS.footReach + 1)] }).heard).toEqual([]);
		expect(play({ 0: [by(12)] }, () => MACHINE).heard).toHaveLength(1);
		expect(play({ 0: [by(NEAR_MISS.craftReach + 1)] }, () => MACHINE).heard).toEqual([]);
	});

	it('is silent when it hits', () => {
		expect(play({ 0: [by(1)] }).heard).toEqual([]);
		expect(play({ 0: [by(DEATH.craftRadius - 1)] }, () => MACHINE).heard).toEqual([]);
	});

	it('cracks as it strikes the street beside them: a pod fires down from its height', () => {
		const down = shot({ x: 0, y: 13, z: 20 }, { x: 0, y: 0, z: 3 }, { lands: 'world' });
		const { heard } = play({ 0: [down] });
		expect(heard).toHaveLength(1);
		expect(heard[0]!.miss.offset.z).toBeCloseTo(3);
	});

	it('is silent when it stops well short, or was fired from past them', () => {
		const short = shot({ x: 3, y: 1.6, z: 110 }, { x: 3, y: 1.6, z: 6 }, { lands: 'world' });
		const away = shot({ x: 3, y: 1.6, z: -2 }, { x: 3, y: 1.6, z: -110 });
		expect(play({ 0: [short, away] }).heard).toEqual([]);
	});

	it('is silent for a cannon shell, and for nobody there to hear', () => {
		expect(play({ 0: [by(3, { kind: 'cannon' })] }).heard).toEqual([]);
		const { heard, state } = play({ 0: [by(3)] }, () => null);
		expect(heard).toEqual([]);
		expect(state.rounds).toEqual([]);
	});

	it('goes by where the pilot is when it gets there', () => {
		const ran = (tick: number): Passed => ({ body: 'pilot', at: { x: tick, y: 0, z: 0 } });
		// Fired 8 m to their right; they have run 5 m that way by the time it comes.
		const { heard } = play({ 0: [by(8)] }, ran);
		expect(heard).toHaveLength(1);
		expect(heard[0]!.miss.offset.x).toBeCloseTo(3);
	});

	it('cracks no more often than the gap, the closest of a volley first', () => {
		const { heard } = play({ 0: [by(3.5), by(-2), by(3)] });
		expect(heard.map((h) => h.miss.offset.x)).toEqual([-2]);
		const storm = Object.fromEntries(Array.from({ length: 60 }, (_, k) => [k, [by(3)]]));
		const ticks = play(storm, undefined, 60).heard.map((h) => h.tick);
		expect(ticks.length).toBeGreaterThan(5);
		for (let i = 1; i < ticks.length; i++)
			expect((ticks[i]! - ticks[i - 1]!) * STEP).toBeGreaterThanOrEqual(NEAR_MISS.gapMs - 1e-6);
	});
});

describe('the crack as heard', () => {
	/** A camera behind the player, looking down +Z: +X is its right. */
	const ear: Ear = {
		eye: { x: 0, y: 8, z: -32 },
		target: { x: 0, y: 2, z: 0 },
		up: { x: 0, y: 1, z: 0 }
	};
	const heard = (s: RoamShot) => crackVoice(play({ 0: [s] }).heard[0]!.miss, ear);

	it('is on the side it passed', () => {
		expect(Math.min(...heard(by(3)).pans)).toBeGreaterThan(0.2);
		expect(Math.max(...heard(by(-3)).pans)).toBeLessThan(-0.2);
	});

	it('crosses from one ear to the other as the round does', () => {
		const pans = heard(shot({ x: -110, y: 1.6, z: 3 }, { x: 110, y: 1.6, z: 3 })).pans;
		expect(pans[0]).toBeLessThan(-0.5);
		expect(pans.at(-1)).toBeGreaterThan(0.5);
		expect([...pans].sort((a, b) => a - b)).toEqual(pans);
	});

	it('is louder and sharper the closer it came', () => {
		const near = heard(by(2));
		const far = heard(by(3.8));
		expect(near.gain).toBeGreaterThan(far.gain);
		expect(near.snap).toBeGreaterThan(far.snap);
		for (const p of [...near.pans, ...far.pans]) expect(Math.abs(p)).toBeLessThanOrEqual(1);
	});
});

it('is on unless the link says off (#3289)', () => {
	expect(['', '?nearmiss=off', '?nearmiss=on'].map(pickNearMiss)).toEqual([true, false, true]);
});
