import { describe, expect, it } from 'vitest';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import { orient, RIM_PROP, SPACE_DRESS_LOOK, spaceDressPlacements } from './spaceDress';
import type { Vec3 } from './math';

// The kitFrame order (render/city/kitFrame rolledMatrix): its own y and z axes in the world.
function axes(yaw: number, tip: number, roll: number): { y: Vec3; z: Vec3 } {
	const cy = Math.cos(yaw),
		sy = Math.sin(yaw),
		ct = Math.cos(tip),
		st = Math.sin(tip),
		cr = Math.cos(roll),
		sr = Math.sin(roll);
	return {
		y: { x: -sr * cy + cr * st * sy, y: cr * ct, z: sr * sy + cr * st * cy },
		z: { x: ct * sy, y: -st, z: ct * cy }
	};
}

describe('space chase dressing (#1023)', () => {
	it('is the torn hull alone, half of it on low power, the same every run', () => {
		const rim = spaceDressPlacements();
		expect(rim.length).toBe(SPACE_DRESS_LOOK.rimCount);
		expect(rim.every((p) => p.prop === RIM_PROP)).toBe(true);
		expect(spaceDressPlacements(true).length).toBe(SPACE_DRESS_LOOK.rimCount / 2);
		expect(spaceDressPlacements()).toEqual(rim);
	});

	it('stands an item up along any normal, facing any way square to it', () => {
		const cases: [Vec3, Vec3][] = [
			[
				{ x: 0, y: 0, z: 1 },
				{ x: 1, y: 0, z: 0 }
			],
			[
				{ x: 0, y: 1, z: 0 },
				{ x: 0, y: 0, z: 1 }
			],
			[
				{ x: 0.6, y: 0, z: 0.8 },
				{ x: 0, y: 1, z: 0 }
			],
			[
				{ x: 0, y: -1, z: 0 },
				{ x: 0.6, y: 0, z: 0.8 }
			]
		];
		for (const [up, front] of cases) {
			const { yaw, tip, roll } = orient(up, front);
			const a = axes(yaw, tip, roll);
			for (const k of ['x', 'y', 'z'] as const) {
				expect(a.y[k]).toBeCloseTo(up[k], 6);
				expect(a.z[k]).toBeCloseTo(front[k], 6);
			}
		}
	});

	it('lays the torn hull on the breach face, round the hole, marked so it shows only with the hole', () => {
		const { center, normal } = NEW_SDF1_LAYOUT.breach;
		const rim = spaceDressPlacements();
		expect(rim.length).toBe(SPACE_DRESS_LOOK.rimCount);
		for (const p of rim) {
			expect(p.prop).toBe(RIM_PROP);
			const off = { x: p.x - center.x, y: p.y - center.y, z: p.z - center.z };
			// On the hull's face, just behind the portal plane.
			expect(off.x * normal.x + off.y * normal.y + off.z * normal.z).toBeCloseTo(-10, 6);
			// Outside the hole itself.
			expect(Math.hypot(off.x / 37.5, off.y / 28.75)).toBeGreaterThan(1);
		}
	});
});
