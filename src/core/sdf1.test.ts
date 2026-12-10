import { describe, expect, it } from 'vitest';
import { pushOut } from './collision/proxy';
import { hullProxies } from './collision/sdf1b';
import { rotateVector } from './math';
import { sdf1Layout } from './mission/breach';
import {
	SDF1_TONE,
	SDF1_TONE_MAX,
	SPAWN_POSITION,
	pickSdf1Tone,
	pickSpawn,
	shipPoint,
	tonesSdf1Material
} from './sdf1';

describe('pickSpawn (?at=, a debug pose for ?intro=0)', () => {
	it('defaults to the free-flight spawn, facing +Z', () => {
		for (const search of ['', '?at=', '?at=nowhere', '?intro=0']) {
			const spawn = pickSpawn(search);
			expect(spawn.position).toEqual(SPAWN_POSITION);
			expect(spawn.orientation).toEqual({ x: 0, y: 0, z: 0, w: 1 });
		}
	});

	describe.each([
		['new', ''],
		['old', '&sdf1=old']
	] as const)('on the %s SDF-1 (#589)', (model, link) => {
		const SDF1_BREACH = sdf1Layout(model).breach;
		it('?at=breach starts out in front of the breach, nose on it', () => {
			const { position, orientation } = pickSpawn(`?at=breach${link}`);
			const c = SDF1_BREACH.center;
			const to = { x: c.x - position.x, y: c.y - position.y, z: c.z - position.z };
			const range = Math.hypot(to.x, to.y, to.z);
			// Out along the portal's normal, in the clear bay in front of it (#391).
			const n = SDF1_BREACH.normal;
			expect(-(to.x * n.x + to.y * n.y + to.z * n.z)).toBeGreaterThan(1000);
			expect(range).toBeLessThan(2500);
			expect(pushOut(hullProxies(model).sealed, position, 7 * 6)).toBeNull();
			const nose = rotateVector(orientation, { x: 0, y: 0, z: 1 });
			const cos = (nose.x * to.x + nose.y * to.y + nose.z * to.z) / range;
			expect(cos).toBeGreaterThan(0.9);
		});

		it('?at=wound sits close in front of the breach, square on and nose on it (#195)', () => {
			const { position, orientation } = pickSpawn(`?at=wound${link}`);
			const c = SDF1_BREACH.center;
			const to = { x: c.x - position.x, y: c.y - position.y, z: c.z - position.z };
			const range = Math.hypot(to.x, to.y, to.z);
			// Close, square on: the whole hole and the hull around it in view.
			expect(range).toBeGreaterThan(1000);
			expect(range).toBeLessThan(1500);
			const n = SDF1_BREACH.normal;
			expect(-(to.x * n.x + to.y * n.y + to.z * n.z) / range).toBeGreaterThan(0.99);
			expect(pushOut(hullProxies(model).sealed, position, 7 * 6)).toBeNull();
			const nose = rotateVector(orientation, { x: 0, y: 0, z: 1 });
			const cos = (nose.x * to.x + nose.y * to.y + nose.z * to.z) / range;
			expect(cos).toBeGreaterThan(0.97);
		});
	});

	it('?at=flank sits off the Prometheus flank, side-on and nose on it (#183)', () => {
		const { position, orientation } = pickSpawn('?at=flank');
		// The carrier's outer face is canon z 245 (collision/sdf1.ts), its hull y -202..-118.
		const face = shipPoint({ x: -220, y: -160, z: 245 });
		const to = { x: face.x - position.x, y: face.y - position.y, z: face.z - position.z };
		expect(-to.z).toBeGreaterThan(800);
		expect(-to.z).toBeLessThan(2000);
		const nose = rotateVector(orientation, { x: 0, y: 0, z: 1 });
		expect(nose.z).toBeCloseTo(-1);
	});

	it('?at=close sits about 150 m off the Prometheus flank, looking along it (#207)', () => {
		const { position, orientation } = pickSpawn('?at=close');
		const face = shipPoint({ x: -220, y: -160, z: 245 });
		expect(position.z - face.z).toBeGreaterThan(100);
		expect(position.z - face.z).toBeLessThan(180);
		expect(position.y).toBeCloseTo(face.y);
		const nose = rotateVector(orientation, { x: 0, y: 0, z: 1 });
		// Toward the flank, and down its length at a slant.
		expect(nose.z).toBeLessThan(-0.5);
		expect(nose.x).toBeGreaterThan(0.3);
	});

	it('returns a copy the caller can keep', () => {
		const a = pickSpawn('');
		a.position.x = 1;
		expect(pickSpawn('').position).toEqual(SPAWN_POSITION);
	});
});

describe('pickSdf1Tone (#636: the new SDF-1 lifted out of near-black)', () => {
	it('lifts the hull by default', () => {
		expect(pickSdf1Tone('')).toBe(SDF1_TONE);
		expect(SDF1_TONE).toBeGreaterThan(1);
	});
	it('leaves the paint as baked with ?sdf1tone=off', () => {
		expect(pickSdf1Tone('?sdf1tone=off')).toBe(1);
		expect(pickSdf1Tone('?sdf1tone=OFF')).toBe(1);
	});
	it('takes a number for tuning, within reason', () => {
		expect(pickSdf1Tone('?sdf1tone=2.5')).toBe(2.5);
		expect(pickSdf1Tone('?sdf1tone=99')).toBe(SDF1_TONE_MAX);
		expect(pickSdf1Tone('?sdf1tone=0.2')).toBe(1);
		expect(pickSdf1Tone('?sdf1tone=junk')).toBe(SDF1_TONE);
	});
});

describe('tonesSdf1Material (which of its 13 materials the lift touches)', () => {
	it('lifts the painted maps and the grey parts', () => {
		for (const name of ['body map', 'leg map', 'Leg parts', 'white blok', 'metal'])
			expect(tonesSdf1Material(name)).toBe(true);
	});
	it('keeps the black, the glass and the engine glow as they are', () => {
		for (const name of ['black', 'glass', 'black engine'])
			expect(tonesSdf1Material(name)).toBe(false);
	});
});
