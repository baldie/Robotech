import { describe, expect, it } from 'vitest';
import { rotateVector } from './flight/model';
import { SDF1_BREACH } from './mission/breach';
import { SPAWN_POSITION, pickSpawn } from './sdf1';

describe('pickSpawn (?at=, a debug pose for ?intro=0)', () => {
	it('defaults to the free-flight spawn, facing +Z', () => {
		for (const search of ['', '?at=', '?at=nowhere', '?intro=0']) {
			const spawn = pickSpawn(search);
			expect(spawn.position).toEqual(SPAWN_POSITION);
			expect(spawn.orientation).toEqual({ x: 0, y: 0, z: 0, w: 1 });
		}
	});

	it('?at=breach starts out in front of the breach, nose on it', () => {
		const { position, orientation } = pickSpawn('?at=breach');
		const c = SDF1_BREACH.center;
		const to = { x: c.x - position.x, y: c.y - position.y, z: c.z - position.z };
		const range = Math.hypot(to.x, to.y, to.z);
		// Out along the portal's normal, in the clear corridor, a run-in away.
		expect(position.x - c.x).toBeGreaterThan(1000);
		expect(range).toBeLessThan(2500);
		const nose = rotateVector(orientation, { x: 0, y: 0, z: 1 });
		const cos = (nose.x * to.x + nose.y * to.y + nose.z * to.z) / range;
		expect(cos).toBeGreaterThan(0.9);
	});

	it('returns a copy the caller can keep', () => {
		const a = pickSpawn('');
		a.position.x = 1;
		expect(pickSpawn('').position).toEqual(SPAWN_POSITION);
	});
});
