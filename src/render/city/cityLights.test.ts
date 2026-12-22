import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import { dressCity } from '../../core/city/dressing';
import { isStreetLamp } from '../../core/city/blackout';
import { windowRects } from '../../core/city/facade';
import { buildInterior } from './interior';
import { interiorFor } from '../../core/city/interior';
import { cityLayout, type Rect } from '../../core/city/layout';
import { groundAt, macrossCity } from '../../core/city/levels';
import { mouthRects } from '../../core/city/tunnel';
import { bakedFronts } from '../../../tools/assets/fronts';
import { EXPERIMENTS } from '../../core/experiments';
import { BLOOMS } from '../bloom/looks';
import { TODAYS_AIR } from './cityAir';
import {
	CITY_LIGHTS,
	facadeSeed,
	LAMP_WARM,
	litPane,
	litWindow,
	pickCityLights,
	POOL_WARM,
	roofLights,
	WINDOW_HOT,
	WINDOW_TONES
} from './cityLights';
import { cityMaterial } from './index';
import { cityLookOf, setCityAir } from './haze';
import { createLampPools, LAMP_ARM, lampPools, type Pool } from './lampPools';
import { CITY_LOOK } from './looks';
import { createCityProps } from './props';

const luma = ([r, g, b]: readonly number[]) => 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
const thresholds = Object.values(BLOOMS).map((l) => l.threshold);
const layout = cityLayout(5);
/** No buildings: every pool whole, one piece of four vertices. */
const open = { ...layout, buildings: [] };
const lamps = dressCity(layout, { lowPower: false }).filter((p) => isStreetLamp(p.item));

describe('the city’s warm lights (#2443)', () => {
	it('is an Experimental choice whose first option is today’s look', () => {
		const entry = EXPERIMENTS.find((e) => e.param === 'citylights')!;
		expect(entry.options.map((o) => o.value)).toEqual([null, 'lived', 'evening']);
		for (const search of ['', '?citylights=off', '?citylights=nope'])
			expect(pickCityLights(search, false)).toBeNull();
		expect(pickCityLights('?citylights=lived', false)).toBe(CITY_LIGHTS.lived);
	});

	it('gives a low-power device the lights without the pools', () => {
		const phone = pickCityLights('?citylights=evening', true)!;
		expect(phone.pool).toBeNull();
		expect(phone.windows).toEqual(CITY_LIGHTS.evening.windows);
	});

	it('leaves today’s material without the lights’ code or uniform', () => {
		const scene = new Scene(new NullEngine());
		const plain = cityMaterial(scene, 'plain', cityLookOf(scene));
		expect(cityLookOf(scene)).toBe(CITY_LOOK);
		expect(plain.options.defines).not.toContain('#define WARM');
		setCityAir(scene, TODAYS_AIR, undefined, CITY_LIGHTS.lived);
		const warm = cityMaterial(scene, 'warm', cityLookOf(scene));
		expect(warm.options.defines).toContain('#define WARM');
		expect(warm.options.uniforms).toContain('warmth');
		scene.dispose();
	});

	it('scatters: some windows of every tone, more in Evening, never a whole city lit', () => {
		const count = (lights: (typeof CITY_LIGHTS)[keyof typeof CITY_LIGHTS]) => {
			const tones = [0, 0, 0, 0];
			for (let b = 0; b < 200; b++)
				for (let room = 0; room < 12; room++)
					for (let storey = 1; storey < 16; storey++)
						tones[litWindow(lights, facadeSeed(b), room, storey)]!++;
			const all = tones.reduce((n, t) => n + t, 0);
			return tones.map((t) => t / all);
		};
		const lived = count(CITY_LIGHTS.lived);
		const evening = count(CITY_LIGHTS.evening);
		expect(1 - lived[0]!).toBeGreaterThan(0.1);
		expect(1 - lived[0]!).toBeLessThan(0.3);
		expect(1 - evening[0]!).toBeGreaterThan(1 - lived[0]! + 0.1);
		expect(1 - evening[0]!).toBeLessThan(0.5);
		for (const t of [...lived.slice(1), ...evening.slice(1)]) expect(t).toBeGreaterThan(0);
	});

	it('lights every part of a pane alike, so its inside and its facade agree', () => {
		const index = layout.buildings.findIndex((b) => b.parts[0]!.facade === 'grid' && !b.depot);
		const b = layout.buildings[index]!;
		const p = b.parts[0]!;
		const g = p.y0;
		let lit = 0;
		for (const r of windowRects(p.facade, p.shops, 0, p.x1 - p.x0, 0, p.y1 - g, p.y1 - g)) {
			const at = (u: number, y: number) =>
				litPane(
					CITY_LIGHTS.evening,
					b,
					index,
					0,
					r.u0 + (r.u1 - r.u0) * u,
					g + r.y0 + (r.y1 - r.y0) * y
				);
			const mid = at(0.5, 0.5);
			for (const [u, y] of [
				[0.05, 0.05],
				[0.95, 0.05],
				[0.05, 0.95],
				[0.95, 0.95]
			] as const)
				expect(at(u, y)).toBe(mid);
			if (mid) lit++;
		}
		expect(lit).toBeGreaterThan(0);
	});

	it('marks lit panes in an inside only with the lights on', () => {
		const id = layout.buildings.findIndex(
			(b) => b.parts.length === 1 && b.parts[0]!.facade === 'ribbon'
		);
		const inside = interiorFor(layout, id);
		const b = layout.buildings[id]!;
		const seeds = (lights?: typeof CITY_LIGHTS.evening) => {
			const uv2 = buildInterior(inside, b, { lights }).glass.uv2s;
			return new Set(Array.from(uv2).filter((_, i) => i % 2));
		};
		expect(seeds()).toEqual(new Set([0]));
		expect(seeds(CITY_LIGHTS.evening).size).toBeGreaterThan(1);
	});

	it('feeds the bloom with lamps, roof lights and far windows, never a near window or a pool (#1248)', () => {
		const least = Math.min(...thresholds);
		for (const c of [LAMP_WARM, WINDOW_HOT]) expect(luma(c)).toBeGreaterThan(least);
		for (const c of [...WINDOW_TONES, POOL_WARM]) expect(luma(c)).toBeLessThan(least);
	});

	it('stands amber lights on the roofs of buildings with no red one', () => {
		const marked = new Set([1, 4]);
		const lights = roofLights(layout.buildings, CITY_LIGHTS.lived, marked);
		expect(lights.length).toBeGreaterThan(20);
		for (const l of lights) {
			expect(marked.has(l.owner)).toBe(false);
			const top = layout.buildings[l.owner]!.parts.at(-1)!;
			expect(l.y).toBeGreaterThan(top.y1);
			expect(l.x > top.x0 && l.x < top.x1 && l.z > top.z0 && l.z < top.z1).toBe(true);
		}
	});

	it('lays each pool on the ground under its lamp’s head, never over a terrace’s edge', () => {
		const pools = lampPools(layout, lamps, CITY_LIGHTS.evening.pool.radius);
		expect(pools.length).toBeGreaterThan(lamps.length * 0.9);
		for (const p of pools) {
			const level = groundAt(layout, p.x, p.z);
			expect(p.y - level).toBeCloseTo(p.lamp.y - groundAt(layout, p.lamp.x, p.lamp.z), 1);
			for (const [u, v] of [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1]
			] as const)
				expect(groundAt(layout, p.x + u * p.radius, p.z + v * p.radius)).toBeCloseTo(level, 1);
		}
	});

	it('lays the pool on the side each kind of lamp has its head, however its pack is baked', async () => {
		const items = [...new Set(lamps.map((l) => l.item))];
		const heads = await bakedFronts(items);
		expect(items.some((i) => heads.get(i)?.yaw)).toBe(true);
		for (const item of items) {
			const lamp = lamps.find((l) => l.item === item)!;
			const [p] = lampPools(open, [lamp], 4);
			const yaw = lamp.yaw - (heads.get(item)?.yaw ?? 0);
			const along = (p!.x - lamp.x) * Math.sin(yaw) + (p!.z - lamp.z) * Math.cos(yaw);
			expect(along, item).toBeCloseTo(LAMP_ARM * lamp.scale, 5);
		}
	});

	it('draws no light inside a building', () => {
		for (const { pool } of Object.values(CITY_LIGHTS)) {
			const pools = lampPools(layout, lamps, pool.radius);
			expect(pools.some((p) => p.pieces.length > 1 || p.pieces[0]!.z1 < p.z + p.radius)).toBe(true);
			let inside = 0;
			for (const p of pools)
				for (const c of p.pieces)
					for (const b of layout.buildings) {
						const g = b.parts[0]!;
						const w = Math.min(c.x1, g.x1) - Math.max(c.x0, g.x0);
						const d = Math.min(c.z1, g.z1) - Math.max(c.z0, g.z0);
						if (w > 1e-3 && d > 1e-3) inside++;
					}
			expect(inside).toBe(0);
		}
	});

	it('hangs no light in the air over the tunnel’s ramps', () => {
		const city = macrossCity(5, { tunnel: true });
		const mouths = mouthRects(city.tunnel!);
		const lights = dressCity(city, { lowPower: false }).filter((p) => isStreetLamp(p.item));
		const pools = lampPools(city, lights, CITY_LIGHTS.evening.pool.radius);
		const over = (c: Rect) =>
			mouths.some((m) => c.x0 < m.x1 && c.x1 > m.x0 && c.z0 < m.z1 && c.z1 > m.z0);
		const square = (p: Pool) => ({
			x0: p.x - p.radius,
			x1: p.x + p.radius,
			z0: p.z - p.radius,
			z1: p.z + p.radius
		});
		expect(pools.filter((p) => over(square(p))).length).toBeGreaterThan(0);
		expect(pools.flatMap((p) => p.pieces).filter(over)).toEqual([]);
	});

	it('puts a pool out with its lamp, and back on a new run', () => {
		const scene = new Scene(new NullEngine());
		const out = new Set<Placement>();
		const some = lamps.slice(0, 5);
		const view = createLampPools(
			scene,
			open,
			some,
			CITY_LOOK,
			CITY_LIGHTS.lived.pool,
			(p) => !out.has(p)
		);
		const on = () => Array.from(view.mesh.getVertexBuffer('on')!.getData() as Float32Array);
		expect(view.count).toBe(5);
		expect(on().every((v) => v === 1)).toBe(true);
		out.add(some[2]!);
		view.update();
		expect(
			on()
				.map((v, i) => (v ? -1 : Math.floor(i / 4)))
				.filter((i) => i >= 0)
		).toEqual([2, 2, 2, 2]);
		out.clear();
		view.update();
		expect(on().every((v) => v === 1)).toBe(true);
		view.dispose();
		scene.dispose();
	});

	it('follows the street: a lamp whose power is cut, or that is knocked down, loses its pool', () => {
		const scene = new Scene(new NullEngine());
		setCityAir(scene, TODAYS_AIR, undefined, CITY_LIGHTS.lived);
		const dressing = lamps.slice(0, 4);
		const props = createCityProps(scene, open, {
			lowPower: true,
			look: cityLookOf(scene),
			dressing
		});
		const mesh = scene.getMeshByName('City lamp pools') as Mesh;
		const lit = () => {
			const on = mesh.getVertexBuffer('on')!.getData() as Float32Array;
			return dressing.map((_, i) => on[i * 4]);
		};
		expect(lit()).toEqual([1, 1, 1, 1]);
		props.setCharrer((p) => (p === dressing[1] ? -1 : 0));
		props.setPoser((p) => p === dressing[3]);
		props.refresh(new Set(dressing.map((p) => p.item)));
		expect(lit()).toEqual([1, 0, 1, 0]);
		props.setCharrer(null);
		props.setPoser(null);
		props.refresh(new Set(dressing.map((p) => p.item)));
		expect(lit()).toEqual([1, 1, 1, 1]);
		props.dispose();
		expect(scene.getMeshByName('City lamp pools')).toBeNull();
		scene.dispose();
	});
});
