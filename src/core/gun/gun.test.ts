import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import { createMode, type ModeState } from '../guardian/mode';
import { STEP_MS } from '../loop';
import {
	aimAt,
	createGun,
	GUN,
	gunReady,
	roundInterval,
	stepGun,
	type Aim,
	type GunState,
	type GunWorld
} from './gun';

const ahead: Aim = { origin: { x: 0, y: 10, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
const open: GunWorld = { boxes: [], target: null };

/** Holds the trigger for `ms`, returning every shot and hit. */
function hold(ms: number, world = open, ready = true, gun: GunState = createGun()) {
	let shots = 0;
	let hits = 0;
	for (let t = 0; t < ms - 1e-9; t += STEP_MS) {
		const step = stepGun(gun, true, ready, ahead, world, STEP_MS);
		gun = step.gun;
		shots += step.shots.length;
		hits += step.hits;
	}
	return { gun, shots, hits };
}

describe('the gun pod fires at the canon rate (#220)', () => {
	it('is the GU-11’s 1,200 rounds a minute: one every 50 ms', () => {
		expect(GUN.roundsPerMinute).toBe(1200);
		expect(roundInterval()).toBe(50);
	});

	it('fires the first round on the step the trigger goes down', () => {
		const step = stepGun(createGun(), true, true, ahead, open, STEP_MS);
		expect(step.shots).toHaveLength(1);
	});

	it('fires 20 rounds in a second held, on 60 Hz steps', () => {
		expect(hold(1000).shots).toBe(20);
	});

	it('cannot beat the rate by tapping', () => {
		let gun = createGun();
		let shots = 0;
		// Down one step, up one step, for a second.
		for (let i = 0; i < 60; i++) {
			const step = stepGun(gun, i % 2 === 0, true, ahead, open, STEP_MS);
			gun = step.gun;
			shots += step.shots.length;
		}
		expect(shots).toBeLessThanOrEqual(20);
	});

	it('fires nothing when not ready, or with no aim', () => {
		expect(hold(1000, open, false).shots).toBe(0);
		expect(stepGun(createGun(), true, true, null, open, STEP_MS).shots).toHaveLength(0);
	});
});

describe('only in Guardian or Battloid, on its legs', () => {
	const at = (form: ModeState['form'], progress: number): ModeState => ({
		...createMode(),
		form,
		progress
	});
	it('never in Fighter, nor mid-transform, nor heading back to Fighter', () => {
		expect(gunReady(null)).toBe(false);
		expect(gunReady(createMode())).toBe(false);
		expect(gunReady(at('guardian', 0.5))).toBe(false);
		expect(gunReady(at('fighter', 1))).toBe(false);
	});
	it('in Guardian and in Battloid, legs down', () => {
		expect(gunReady(at('guardian', 1))).toBe(true);
		expect(gunReady(at('battloid', 1))).toBe(true);
	});
});

describe('where a round lands', () => {
	it('down the line ahead, on the first building in the way', () => {
		const wall = box({ x: 0, y: 10, z: 300 }, { x: 20, y: 20, z: 5 });
		const shot = aimAt(ahead, { boxes: [wall], target: null });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(295);
		expect(shot.travelMs).toBeCloseTo((295 / GUN.roundSpeed) * 1000);
	});

	it('nowhere past its range', () => {
		const far = box({ x: 0, y: 10, z: GUN.range + 50 }, { x: 20, y: 20, z: 5 });
		const shot = aimAt(ahead, { boxes: [far], target: null });
		expect(shot.lands).toBe('none');
		expect(shot.to.z).toBeCloseTo(GUN.range);
	});

	it('on the intruder straight ahead', () => {
		const shot = aimAt(ahead, { boxes: [], target: { x: 0, y: 10, z: 400 } });
		expect(shot.lands).toBe('target');
		expect(shot.to.z).toBeCloseTo(400 - GUN.targetRadius);
	});

	it('on the intruder well above the line, if it is ahead: the player cannot pitch', () => {
		const shot = aimAt(ahead, { boxes: [], target: { x: 0, y: 150, z: 300 } });
		expect(shot.lands).toBe('target');
	});

	it('not on an intruder off to the side, or behind', () => {
		expect(aimAt(ahead, { boxes: [], target: { x: 120, y: 10, z: 300 } }).lands).toBe('none');
		expect(aimAt(ahead, { boxes: [], target: { x: 0, y: 10, z: -300 } }).lands).toBe('none');
	});

	it('not through a building between', () => {
		const wall = box({ x: 0, y: 10, z: 200 }, { x: 20, y: 200, z: 5 });
		const shot = aimAt(ahead, { boxes: [wall], target: { x: 0, y: 40, z: 400 } });
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeCloseTo(195);
	});
});

describe('a hit registers when the round gets there', () => {
	const target = { x: 0, y: 10, z: 307 };
	const world = { boxes: [], target };
	it('lands each round on the intruder after its flight, not before', () => {
		const flight = ((307 - GUN.targetRadius) / GUN.roundSpeed) * 1000;
		const first = stepGun(createGun(), true, true, ahead, world, STEP_MS);
		expect(first.hits).toBe(0);
		let gun = first.gun;
		let hits = 0;
		let landedAt = -1;
		for (let t = STEP_MS; t < 1000; t += STEP_MS) {
			const step = stepGun(gun, false, true, ahead, world, STEP_MS);
			gun = step.gun;
			if (step.hits && landedAt < 0) landedAt = t;
			hits += step.hits;
		}
		expect(hits).toBe(1);
		expect(landedAt).toBeGreaterThanOrEqual(flight);
		expect(landedAt).toBeLessThan(flight + STEP_MS * 1.5);
	});

	it('a held second lands about twenty', () => {
		const held = hold(1000, world);
		const after = hold(500, world, false, held.gun);
		expect(held.hits + after.hits).toBe(20);
	});
});
