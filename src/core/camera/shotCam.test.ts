// The shot camera (#1315): `?shotcam=` read, and the eye it makes.
import { describe, expect, it } from 'vitest';
import {
	absoluteYaw,
	facadePoint,
	lookOf,
	pickShotCam,
	SHOT_CAM_DEFAULT_DIST,
	shotView
} from './shotCam';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('?shotcam= (#1315)', () => {
	it('reads every target, with defaults for what is left out', () => {
		expect(pickShotCam('')).toBeNull();
		expect(pickShotCam('?shotcam=nonsense')).toBeNull();
		expect(pickShotCam('?shotcam=craft')).toMatchObject({
			target: { kind: 'craft' },
			dist: SHOT_CAM_DEFAULT_DIST,
			yaw: 0,
			pitch: 0,
			lift: null,
			relative: false
		});
		expect(pickShotCam('?shotcam=foe')?.target).toEqual({ kind: 'foe', index: null });
		expect(pickShotCam('?shotcam=foe:2')?.target).toEqual({ kind: 'foe', index: 2 });
		expect(pickShotCam('?shotcam=foe:-1')).toBeNull();
		expect(pickShotCam('?shotcam=building:near')?.target).toEqual({ kind: 'building', id: 'near' });
		expect(pickShotCam('?shotcam=building:12')?.target).toEqual({ kind: 'building', id: 12 });
		expect(pickShotCam('?shotcam=10:-5.5:20')?.target).toEqual({
			kind: 'point',
			at: { x: 10, y: -5.5, z: 20 }
		});
		const c = pickShotCam('?shotcam=destroid,34,~150,-6,2')!;
		expect(c.target).toEqual({ kind: 'destroid' });
		expect(c.dist).toBe(34);
		expect(c.relative).toBe(true);
		close(c.yaw, (150 * Math.PI) / 180);
		close(c.pitch, (-6 * Math.PI) / 180);
		expect(c.lift).toBe(2);
	});

	it('puts the eye `dist` back along its look from the target, and looks at it', () => {
		const cam = pickShotCam('?shotcam=craft,10,90,-30')!;
		const v = shotView(cam, { x: 0, y: 0, z: 0 });
		const f = lookOf(cam);
		// Looking down +x and down: the eye sits behind on -x, above.
		expect(v.eye.x).toBeLessThan(0);
		expect(v.eye.y).toBeGreaterThan(0);
		close(Math.hypot(v.eye.x, v.eye.y, v.eye.z), 10);
		close(v.target.x, 0);
		close(f.x, Math.cos(-Math.PI / 6));
	});

	it('at dist 0 is the eye itself, looking past', () => {
		const v = shotView(pickShotCam('?shotcam=pilot,0,0,0')!, { x: 1, y: 2, z: 3 });
		expect(v.eye).toEqual({ x: 1, y: 2, z: 3 });
		close(v.target.z, 13);
	});

	it('turns a ~ yaw from the target heading', () => {
		const cam = pickShotCam('?shotcam=craft,10,~90')!;
		close(absoluteYaw(cam, Math.PI / 2).yaw, Math.PI);
		expect(absoluteYaw(cam, 0).relative).toBe(false);
	});

	it('aims a building at its facade facing the eye, up its walls', () => {
		const b = { lot: { x0: 0, x1: 20, z0: 0, z1: 40 }, ground: 0, top: 30 };
		// Looking down +z: the facade at z0.
		const p = facadePoint(b, { yaw: 0, lift: null });
		close(p.x, 10);
		close(p.z, 0);
		close(p.y, 12);
		// Looking down -x: the facade at x1, lifted as asked.
		const q = facadePoint(b, { yaw: -Math.PI / 2, lift: 5 });
		close(q.x, 20);
		close(q.z, 20);
		close(q.y, 5);
	});
});
