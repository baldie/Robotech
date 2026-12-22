import { describe, expect, it } from 'vitest';
import { PROMETHEUS_DECK } from './intro/launch';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import {
	orient,
	pickSpaceDress,
	RIM_PROP,
	SPACE_DRESS_LOOK,
	spaceDressPlacements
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

const deckStores = () => spaceDressPlacements('deck').filter((p) => p.prop !== RIM_PROP);

describe('space chase dressing (#1023)', () => {
	it('always has the torn hull, and the deck stores only when the menu picks them', () => {
		expect(pickSpaceDress('')).toBe('off');
		// The words decided on #2440 are gone from the menu: a stored one is today's game.
		for (const old of ['wreck', 'rim', 'all', 'bogus'])
			expect(pickSpaceDress(`?spacedress=${old}`)).toBe('off');
		expect(pickSpaceDress('?spacedress=Deck')).toBe('deck');
		const rim = spaceDressPlacements('off');
		expect(rim.length).toBe(SPACE_DRESS_LOOK.rimCount);
		expect(rim.every((p) => p.prop === RIM_PROP)).toBe(true);
		expect(spaceDressPlacements('off', true).length).toBe(SPACE_DRESS_LOOK.rimCount / 2);
		expect(deckStores().length).toBeGreaterThan(0);
	});

	it('is the same every run', () => {
		expect(spaceDressPlacements('deck')).toEqual(spaceDressPlacements('deck'));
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

	it('lays the deck stores on the deck, clear of the launch lane', () => {
		const D = PROMETHEUS_DECK;
		for (const p of deckStores()) {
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
		const rim = spaceDressPlacements('off');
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
