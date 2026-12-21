import { describe, expect, it } from 'vitest';
import { PROMETHEUS_DECK } from './intro/launch';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import {
	distanceToLine,
	orient,
	pickSpaceDress,
	RIM_PROP,
	slicesOf,
	SPACE_DRESS_LOOK,
	spaceDressPlacements,
	wreckLine
} from './spaceDress';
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
	it('is off unless the menu picks a slice', () => {
		expect(pickSpaceDress('')).toBe('off');
		expect(pickSpaceDress('?spacedress=bogus')).toBe('off');
		expect(pickSpaceDress('?spacedress=Wreck')).toBe('wreck');
		expect(spaceDressPlacements('off')).toEqual([]);
		expect(slicesOf('all')).toEqual(['wreck', 'deck', 'rim']);
	});

	it('is the same every run', () => {
		expect(spaceDressPlacements('all')).toEqual(spaceDressPlacements('all'));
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

	it('keeps the wreck off the line the intruder and the fighter fly', () => {
		const line = wreckLine();
		const wreck = spaceDressPlacements('wreck');
		expect(wreck.length).toBe(SPACE_DRESS_LOOK.wreckCount);
		for (const p of wreck)
			expect(distanceToLine(p, line)).toBeGreaterThanOrEqual(SPACE_DRESS_LOOK.wreckClear - 1e-6);
		expect(spaceDressPlacements('wreck', true).length).toBe(SPACE_DRESS_LOOK.wreckCount / 2);
	});

	it('lays the deck stores on the deck, clear of the launch lane', () => {
		const D = PROMETHEUS_DECK;
		for (const p of spaceDressPlacements('deck')) {
			expect(p.y).toBe(D.top);
			expect(p.x).toBeGreaterThan(D.islandX - 400);
			expect(p.x).toBeLessThan(D.deckEndX);
			expect(p.z).toBeGreaterThan(D.portZ);
			expect(p.z).toBeLessThan(D.starboardZ);
			expect(Math.abs(p.z - D.z)).toBeGreaterThan(25);
		}
	});

	it('lays the torn hull on the breach face, round the hole, marked so it shows only with the hole', () => {
		const { center, normal } = NEW_SDF1_LAYOUT.breach;
		const rim = spaceDressPlacements('rim');
		expect(rim.length).toBe(SPACE_DRESS_LOOK.rimCount);
		for (const p of rim) {
			expect(p.prop).toBe(RIM_PROP);
			const off = { x: p.x - center.x, y: p.y - center.y, z: p.z - center.z };
			// On the hull's face, just behind the portal plane.
			expect(off.x * normal.x + off.y * normal.y + off.z * normal.z).toBeCloseTo(-10, 6);
			// Outside the hole itself.
			expect(Math.hypot(off.x / 37.5, off.y / 28.75)).toBeGreaterThan(1);
		}
		expect(spaceDressPlacements('wreck').every((p) => p.prop !== RIM_PROP)).toBe(true);
	});
});
