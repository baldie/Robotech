import { describe, expect, it } from 'vitest';
import { SURFACE_REACH, buildingParts, groundSurface, surfaceAt } from './surface';
import type { CityLayout, Part } from './layout';

const part = (over: Partial<Part>): Part =>
	({ x0: 0, x1: 20, z0: 0, z1: 20, y0: 0, y1: 40, ...over }) as Part;

describe('which surface a hit is on (#225)', () => {
	const tower = [part({})];

	it('is the wall at the side, whatever the height', () => {
		expect(surfaceAt(tower, { x: -0.2, y: 10, z: 10 })).toBe('wall');
		expect(surfaceAt(tower, { x: 20, y: 25, z: 5 })).toBe('wall');
		expect(surfaceAt(tower, { x: 10, y: 39, z: 20.5 })).toBe('wall');
	});

	it('is the roof over the top, near it', () => {
		expect(surfaceAt(tower, { x: 10, y: 40, z: 10 })).toBe('roof');
		expect(surfaceAt(tower, { x: 10, y: 41.5, z: 10 })).toBe('roof');
		expect(surfaceAt(tower, { x: 10, y: 39.7, z: 10 })).toBe('roof');
	});

	it('is neither in the air, or in the street', () => {
		expect(surfaceAt(tower, { x: -30, y: 10, z: 10 })).toBeNull();
		expect(surfaceAt(tower, { x: 10, y: 40 + SURFACE_REACH + 1, z: 10 })).toBeNull();
		expect(surfaceAt([], { x: 0, y: 0, z: 0 })).toBeNull();
	});

	it('takes the nearest of a stepped building’s parts', () => {
		const stepped = [part({ y1: 30 }), part({ x0: 5, x1: 15, z0: 5, z1: 15, y0: 30, y1: 60 })];
		// The lower roof, beside the upper block's foot.
		expect(surfaceAt(stepped, { x: 2, y: 30.2, z: 10 })).toBe('roof');
		// The upper block's wall, above the lower roof.
		expect(surfaceAt(stepped, { x: 5, y: 45, z: 10 })).toBe('wall');
	});

	it('lists a layout’s parts once, flat', () => {
		const layout = {
			buildings: [{ parts: [part({}), part({})] }, { parts: [part({})] }]
		} as unknown as CityLayout;
		expect(buildingParts(layout)).toHaveLength(3);
		expect(buildingParts(layout)).toBe(buildingParts(layout));
	});
});

describe('what the pilot’s foot comes down on (#416)', () => {
	const layout = {
		open: [
			{ kind: 'park', x0: 100, x1: 160, z0: 0, z1: 40 },
			{ kind: 'plaza', x0: 200, x1: 260, z0: 0, z1: 40 }
		],
		streets: [{ axis: 'x', at: -50, width: 40, median: 6, from: 0, to: 600 }],
		buildings: [
			{ roof: 'garden', parts: [part({ x0: 300, x1: 320, z0: 0, z1: 20, y1: 30 })] },
			{ roof: 'bare', parts: [part({ x0: 400, x1: 420, z0: 0, z1: 20, y1: 30 })] }
		]
	} as unknown as CityLayout;
	const at = (x: number, y: number, z: number) => groundSurface(layout, { x, y, z });

	it('is grass on a park, the median and a garden roof', () => {
		expect(at(130, 0.35, 20)).toBe('grass');
		expect(at(130, 6.35, 20)).toBe('grass');
		expect(at(300, 0.6, -50)).toBe('grass');
		expect(at(310, 30, 10)).toBe('grass');
	});

	it('is concrete on a plaza, the lanes, a bare roof, and up on the highway over the median', () => {
		expect(at(230, 0.25, 20)).toBe('concrete');
		expect(at(300, 0, -60)).toBe('concrete');
		expect(at(410, 30, 10)).toBe('concrete');
		expect(at(300, 8, -50)).toBe('concrete');
		// Inside the garden building, floors below the roof.
		expect(at(310, 12, 10)).toBe('concrete');
	});
});
