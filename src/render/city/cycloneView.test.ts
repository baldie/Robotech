import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { CYCLONE_SIZE } from '../../core/drive';
import { auditShadows } from '../shadowPolicy';
import { createCycloneView, cycloneWheel, STAND_IN } from './cycloneView';
import { CITY_LOOK } from './looks';

const EYE = { x: 0, y: 2, z: -6 };
const LEVEL = { pitch: 0, roll: 0, lift: 0 };

describe('the Cyclone’s stand-in (#2894)', () => {
	const scene = new Scene(new NullEngine());
	const view = createCycloneView(scene, CITY_LOOK);
	const stand = (z: number, steer = 0) =>
		view.frame({ at: { x: 0, y: 0, z }, heading: 0, steer, stance: LEVEL }, EYE);

	it('is the size core rides, wheels on the road', () => {
		stand(0);
		const lo = new Vector3(Infinity, Infinity, Infinity);
		const hi = new Vector3(-Infinity, -Infinity, -Infinity);
		for (const m of view.meshes) {
			m.computeWorldMatrix(true);
			const { minimumWorld, maximumWorld } = m.getBoundingInfo().boundingBox;
			lo.minimizeInPlace(minimumWorld);
			hi.maximizeInPlace(maximumWorld);
		}
		expect(lo.y).toBeCloseTo(0, 1);
		expect(hi.y - lo.y).toBeCloseTo(CYCLONE_SIZE.h, 1);
		expect(hi.x - lo.x).toBeCloseTo(CYCLONE_SIZE.hw * 2, 1);
		expect(hi.z - lo.z).toBeCloseTo(CYCLONE_SIZE.hd * 2, 1);
	});

	it('is one flat colour, and casts', () => {
		const colours = new Set<string>();
		for (const m of view.meshes) {
			const c = m.getVerticesData('color')!;
			for (let i = 0; i < c.length; i += 4) colours.add([c[i], c[i + 1], c[i + 2]].join());
		}
		expect(colours.size).toBe(1);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('has wheels whose every face looks outward, so the sun lights them as it does the body', () => {
		const { positions: p, normals: n } = cycloneWheel();
		for (let i = 0; i < p.length; i += 9) {
			const mid = [0, 1, 2].map((k) => (p[i + k]! + p[i + 3 + k]! + p[i + 6 + k]!) / 3);
			const out = mid[0]! * n[i]! + mid[1]! * n[i + 1]! + mid[2]! * n[i + 2]!;
			expect(out, `face ${i / 9}`).toBeGreaterThan(0);
		}
	});

	it('turns its wheels as far as it goes, and not for a jump back to its start', () => {
		const [, front, rear] = view.meshes;
		stand(0);
		const from = rear!.rotation.x;
		stand(0.5, 1);
		expect(rear!.rotation.x - from).toBeCloseTo(0.5 / STAND_IN.wheel, 5);
		expect(front!.rotation.x).toBe(rear!.rotation.x);
		expect(front!.rotation.y).toBeGreaterThan(0.1);
		const was = rear!.rotation.x;
		stand(300);
		expect(rear!.rotation.x).toBe(was);
	});
});
