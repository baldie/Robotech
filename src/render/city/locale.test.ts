import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Matrix, Vector3, type Vector4 } from '@babylonjs/core/Maths/math';
import { Scene } from '@babylonjs/core/scene';
import {
	CITY,
	cityLayout,
	type Building,
	type CityLayout,
	type Rect
} from '../../core/city/layout';
import type { Locale } from '../../core/world/locale';
import { buildCity } from './build';
import type { Geo } from './geometry';
import { createCity } from './index';
import { CITY_LOOK } from './looks';
import { createShadowRig } from './shadowRig';

// The drawn half of core/world/locale.test.ts (#2808): the ship's walls, ceiling
// and window are drawn only where a city's place has them, and its street and
// its tiles cover the place's own ground.

/** The town's ground: none of it over the hold's. */
const GROUND: Rect = { x0: 3000, x1: 3400, z0: 2000, z1: 2300 };

/** One main street down the middle of `ground`, and five two-storey houses along each side. */
function town(ground: Rect = GROUND): CityLayout {
	const city = cityLayout(1);
	const main = (ground.z0 + ground.z1) / 2;
	const facade = city.buildings[0]!.parts[0]!.facade;
	const house = (x: number, z0: number): Building => {
		const lot = { x0: x, x1: x + 20, z0, z1: z0 + 16 };
		return {
			lot,
			archetype: city.buildings[0]!.archetype,
			roof: city.buildings[0]!.roof,
			parapet: false,
			parts: [{ ...lot, shape: 'box', y0: 0, y1: 8, facade, color: 0, shops: false }]
		};
	};
	const locale: Locale = {
		ground,
		wallBands: [],
		esplanade: 0,
		windowDepth: 0,
		sky: 300,
		castTop: 20,
		shell: false
	};
	return {
		seed: 5,
		streets: [{ axis: 'x', at: main, width: 12, median: 0, from: ground.x0, to: ground.x1 }],
		buildings: [60, 120, 180, 240, 300].flatMap((x) => [
			house(ground.x0 + x, main + 12),
			house(ground.x0 + x, main - 12 - 16)
		]),
		open: [],
		props: [],
		bridges: [],
		signs: [],
		windowWall: { x: ground.x1, sill: 0, columns: [], rows: [] },
		highway: null,
		gantries: [],
		awnings: [],
		locale
	};
}

/** The box round everything `g` draws. */
function boundsOf(g: Geo) {
	const lo = [Infinity, Infinity, Infinity],
		hi = [-Infinity, -Infinity, -Infinity];
	g.positions.forEach((v, i) => {
		lo[i % 3] = Math.min(lo[i % 3]!, v);
		hi[i % 3] = Math.max(hi[i % 3]!, v);
	});
	return { x0: lo[0], x1: hi[0], y0: lo[1], y1: hi[1], z0: lo[2], z1: hi[2] };
}

describe('a town drawn on its own ground (#2808)', () => {
	const built = buildCity(town(), { lowPower: false, ruins: true });

	it("draws its street over its own ground, with none of the ship's walls or ceiling", () => {
		// The hold's mesh is the street alone: flat, edge to edge.
		expect(boundsOf(built.hold)).toEqual({ ...GROUND, y0: 0, y1: 0 });
		expect(built.hold.triangleCount).toBe(2);
	});

	it('spreads its buildings over its tiles, each where it stands', () => {
		// Its street runs down the middle: the middle tile of each quarter of its length.
		const used = new Set(built.ruins!.map((r) => r.ranges[0]!.tile));
		expect([...used].sort((a, b) => a - b)).toEqual([1, 4, 7, 10]);
		// No tile reaches much past its share of the ground, a house over at most.
		for (const t of built.tiles.filter((g) => g.indices.length)) {
			const b = boundsOf(t);
			expect(b.x1! - b.x0!).toBeLessThan((GROUND.x1 - GROUND.x0) / 4 + 20);
		}
	});

	it("shuts no road end with the hold's doors, even where its road ends on the hold's wall", () => {
		const t = town({ x0: CITY.x0, x1: CITY.x0 + 400, z0: -150, z1: 150 });
		const tiles = (endDoors: boolean) =>
			buildCity(t, { lowPower: false, endDoors }).tiles.map((g) => g.triangleCount);
		expect(tiles(true)).toEqual(tiles(false));
	});

	it('has no window glass', () => {
		const names = (layout: CityLayout) => {
			const scene = new Scene(new NullEngine());
			createCity(scene, layout, { lowPower: true, look: CITY_LOOK });
			return scene.meshes.map((m) => m.name);
		};
		const drawn = names(town());
		expect(drawn).toContain('City hold');
		expect(drawn).not.toContain('City window glass');
		// The city keeps its own, drawn where it was: after the lanes.
		const city = names(cityLayout(1));
		expect(city.indexOf('City window glass')).toBe(city.indexOf('City lanes') + 1);
	});
});

describe("a town's light and shadow maps (#2809)", () => {
	/** What the street's shader is handed for `layout`: the contact field and its box, the far map's matrix, the hull tiles. */
	function mapsOf(layout: CityLayout) {
		const engine = new NullEngine();
		// NullEngine calls itself WebGL 1, which gets no shadow maps.
		Object.defineProperty(engine, 'version', { get: () => 2 });
		const scene = new Scene(engine);
		scene.activeCamera = new FreeCamera('eye', new Vector3(0, 60, 0), scene);
		const rig = createShadowRig(scene, layout, { lowPower: false, look: CITY_LOOK });
		const m = new ShaderMaterial('m', scene, { vertexSource: '', fragmentSource: '' }, {});
		rig.receive(m, 'city');
		const field = m['_textures']['contact']!;
		const data = field.getInternalTexture()!._bufferView as Uint8Array;
		const { width, height } = field.getSize();
		const box = m['_vectors4']['contactBox'] as Vector4;
		/** The field's texel at a point of the ground, as the shader finds it (clamped at its edges). */
		const at = (x: number, z: number) => {
			const texel = (u: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(u * n)));
			const i = texel((x - box.x) * box.z, width),
				k = texel((z - box.y) * box.w, height);
			const [building, prop, open] = data.subarray((k * width + i) * 4);
			return { building: building!, prop: prop!, open: open! };
		};
		return { at, width, height, far: m['_matrices']['shadowM3'] as Matrix, hulls: rig.meshes };
	}
	const layout = town();
	const maps = mapsOf(layout);
	const lot = layout.buildings[0]!.lot;
	const mid = (lot.x0 + lot.x1) / 2;
	/** Open ground in the town's far corner, clear of every house. */
	const clear = { x: GROUND.x1 - 5, z: GROUND.z1 - 5 };

	it('shades the ground at the foot of a house, and not the open ground', () => {
		expect(maps.at(mid, lot.z0 - 1).building).toBeLessThan(100);
		expect(maps.at(clear.x, clear.z).building).toBe(255);
	});

	it('takes open sky from the ground beside a house, and not from open ground', () => {
		expect(maps.at(mid, lot.z0 - 1).open).toBeLessThan(240);
		expect(maps.at(clear.x, clear.z).open).toBe(255);
	});

	it('sizes the contact field by its own ground', () => {
		expect([maps.width, maps.height]).toEqual([200, 150]);
		const city = mapsOf(cityLayout(1));
		expect([city.width, city.height]).toEqual([1200, 700]);
	});

	it('holds every house, and the ground its shadow falls on, in the far shadow map', () => {
		for (const x of [GROUND.x0, GROUND.x1])
			for (const y of [0, 8])
				for (const z of [GROUND.z0, GROUND.z1]) {
					const p = Vector3.TransformCoordinates(new Vector3(x, y, z), maps.far);
					for (const v of [p.x, p.y]) expect(Math.abs(v - 0.5)).toBeLessThan(0.49);
					expect(p.z).toBeGreaterThan(0);
					expect(p.z).toBeLessThan(1);
				}
		// Fitted to the town, not to a hold round it: a map's width is under twice the ground's.
		const across = 1 / Math.hypot(maps.far.m[0]!, maps.far.m[4]!, maps.far.m[8]!);
		expect(across).toBeLessThan((GROUND.x1 - GROUND.x0) * 2);
	});

	it('cuts its shadow casters into tiles over its own ground', () => {
		// Ten houses, five along each side of the street: no two in one tile.
		expect(maps.hulls.length).toBe(10);
	});
});
