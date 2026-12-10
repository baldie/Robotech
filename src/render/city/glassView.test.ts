import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Scene } from '@babylonjs/core/scene';
import { GLASS } from '../../core/city/glass';
import type { Building, CityLayout, Part } from '../../core/city/layout';
import { NO_INSIDE, OVERLAY_PULL, buildingOfPane, createGlassKit, paneFace } from './glassView';
import { SEED_STEPS } from './geometry';
import { CITY_LOOK } from './looks';
import { SHARD_POINTS, SHARDS } from '../../core/city/shards';
import { pickPanes } from '../../core/city/pick';

const part = (over: Partial<Part>): Part => ({
	x0: 0,
	x1: 120,
	z0: 0,
	z1: 30,
	y0: 0,
	y1: 4.4,
	shape: 'box',
	facade: 'plain',
	color: 0,
	shops: false,
	...over
});
const layout = {
	buildings: [
		{
			lot: { x0: 0, x1: 120, z0: 0, z1: 30 },
			archetype: 'podium',
			roof: 'bare',
			parapet: false,
			parts: [part({ shops: true }), part({ y0: 4.4, y1: 120, facade: 'curtain' })]
		} satisfies Building
	]
} as unknown as CityLayout;

describe('the glass, drawn', () => {
	it('draws nothing until something breaks, then at most three calls; a new run clears it', () => {
		const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower: false });
		const eye = { x: 40, y: 3, z: -30 };
		kit.frame(16, eye);
		expect(kit.stats()).toMatchObject({ panes: 0, drawCalls: 0, triangles: 0 });
		const n = kit.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		expect(n).toBeGreaterThan(0);
		let heard = 0;
		for (let t = 0; t < 1000; t += 16) heard += kit.frame(16, eye).length;
		expect(heard).toBe(n);
		const mid = kit.stats();
		expect(mid.panes).toBe(n);
		expect(mid.shards).toBeGreaterThan(0);
		expect(mid.drawCalls).toBeLessThanOrEqual(3);
		for (let t = 0; t < 8000; t += 16) kit.frame(16, eye);
		const after = kit.stats();
		// The shards are down: the panes stay broken, glitter on the pavement.
		expect(after).toMatchObject({ panes: n, shards: 0 });
		expect(after.glitter).toBeGreaterThan(0);
		kit.reset();
		kit.frame(16, eye);
		expect(kit.stats()).toMatchObject({ panes: 0, shards: 0, glitter: 0, drawCalls: 0 });
	});

	it('holds its caps through a worst case: hit after hit all along a tower', () => {
		for (const lowPower of [false, true]) {
			const power = lowPower ? 'lowPower' : 'desktop';
			const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower });
			const eye = { x: 60, y: 20, z: -60 };
			let peak = { shards: 0, glitter: 0, triangles: 0 };
			for (let k = 0; k < 40; k++) {
				kit.hit('missile', { x: 3 * k, y: 2 + 2.5 * k, z: -2 });
				for (let t = 0; t < 10; t++) {
					kit.frame(16, eye);
					const s = kit.stats();
					peak = {
						shards: Math.max(peak.shards, s.shards),
						glitter: Math.max(peak.glitter, s.glitter),
						triangles: Math.max(peak.triangles, s.triangles)
					};
				}
			}
			expect(peak.shards).toBe(GLASS.shards[power]);
			expect(peak.glitter).toBeLessThanOrEqual(GLASS.glitter[power]);
			expect(kit.stats().drawCalls).toBeLessThanOrEqual(3);
		}
	});
});

describe('the broken pane in depth (David, 2026-12-09: it flickered against its glass)', () => {
	it('slides toward the eye more with range, within its cap', () => {
		const pull = (d: number) =>
			Math.min(OVERLAY_PULL.max, OVERLAY_PULL.base + d * OVERLAY_PULL.perMetre);
		expect(pull(10)).toBeGreaterThan(0.03);
		expect(pull(200)).toBeGreaterThan(pull(10));
		expect(pull(200)).toBeGreaterThanOrEqual(0.5);
		expect(pull(5000)).toBe(OVERLAY_PULL.max);
		// Never past the camera's near plane at the closest a pane is seen.
		expect(pull(5)).toBeLessThan(5);
	});
});

describe('a broken pane from behind its wall (#438: it floated in the street)', () => {
	// The test building's street face is z = 0, its out -z: the street is z < 0.
	const pane = { x: 33, z: 0, out: [0, -1] as const };

	it('shows its street face from the street, whatever building is entered', () => {
		expect(paneFace({ x: 30, z: -20 }, pane, 0, NO_INSIDE)).toBe('street');
		expect(paneFace({ x: 30, z: -20 }, pane, 0, 3)).toBe('street');
	});

	it('draws nothing with the camera behind the wall, in a building whose inside is not drawn', () => {
		// The chase camera pushed through the wall in Guardian: the wall is culled from here.
		expect(paneFace({ x: 33, z: 2 }, pane, 0, NO_INSIDE)).toBeNull();
		// Another building's inside drawn is not this one's.
		expect(paneFace({ x: 33, z: 2 }, pane, 0, 1)).toBeNull();
	});

	it('shows its room face only from inside the building whose inside is drawn', () => {
		expect(paneFace({ x: 33, z: 2 }, pane, 0, 0)).toBe('room');
	});

	it('knows each pane its building, and the kit hands the drawn inside to its shader', () => {
		expect(buildingOfPane({ id: '12.1.0.40.88' })).toBe(12);
		expect(buildingOfPane({ id: '0.0.3.0.0' })).toBe(0);
		expect(buildingOfPane({ id: 'x' })).not.toBe(NO_INSIDE);
		const scene = new Scene(new NullEngine());
		const kit = createGlassKit(scene, layout, CITY_LOOK, { lowPower: false });
		const n = kit.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		expect(n).toBeGreaterThan(0);
		// The camera behind the wall, inside the building, its inside not drawn.
		const behind = { x: 33, y: 3, z: 2 };
		for (let t = 0; t < 200; t += 16) kit.frame(16, behind);
		expect(kit.inside).toBe(NO_INSIDE);
		kit.frame(16, behind, 0);
		expect(kit.inside).toBe(0);
		kit.frame(16, behind);
		expect(kit.inside).toBe(NO_INSIDE);
	});
});

describe('broken panes hold still as the camera moves (#486)', () => {
	it.each(['shards', 'round'] as const)(
		'rounds the seed back to its step before any hash, and lies in front of its glass square on (%s)',
		(panes) => {
			const scene = new Scene(new NullEngine());
			createGlassKit(scene, layout, CITY_LOOK, { lowPower: false, panes });
			const m = scene.getMaterialByName('City broken glass') as ShaderMaterial;
			const source = (m.shaderPath as { fragmentSource: string }).fragmentSource;
			const uses = source.split('\n').filter((line) => line.includes('vPane.w'));
			expect(uses).toHaveLength(1);
			expect(uses[0]).toContain(`floor(vPane.w * ${SEED_STEPS.toFixed(1)} + 0.5)`);
			// zOffset alone is a slope factor: nothing for a pane seen square on.
			expect(m.zOffsetUnits).toBeLessThan(0);
		}
	);
});

describe('broken panes crack into shards (#565)', () => {
	const source = (panes?: 'shards' | 'round') => {
		const scene = new Scene(new NullEngine());
		createGlassKit(scene, layout, CITY_LOOK, { lowPower: false, ...(panes ? { panes } : {}) });
		const m = scene.getMaterialByName('City broken glass') as ShaderMaterial;
		return (m.shaderPath as { fragmentSource: string }).fragmentSource;
	};

	it('draws the crack web by default, built from core/city/shards, and the star with ?panes=round', () => {
		const shards = source();
		expect(shards).toContain(`const int POINTS = ${SHARD_POINTS};`);
		expect(shards).toContain(`${SHARDS.sectors[0].toFixed(1)} + floor(h1(seed + 3.0)`);
		for (const ring of SHARDS.rings) expect(shards).toContain(String(ring));
		expect(shards).not.toContain('teeth');
		const round = source('round');
		expect(round).toContain('teeth');
		expect(round).not.toContain('POINTS');
	});

	it('costs no triangle and no texture: still one quad a pane', () => {
		const scene = new Scene(new NullEngine());
		const kit = createGlassKit(scene, layout, CITY_LOOK, { lowPower: false });
		const n = kit.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		for (let t = 0; t < 400; t += 16) kit.frame(16, { x: 40, y: 3, z: -30 });
		expect(kit.stats().panes).toBe(n);
		const m = scene.getMaterialByName('City broken glass') as ShaderMaterial;
		expect(Object.keys((m as unknown as { _textures: object })._textures)).toHaveLength(0);
		expect(scene.textures).toHaveLength(0);
	});

	it('is picked from the link: shards unless ?panes=round', () => {
		expect(pickPanes('')).toBe('shards');
		expect(pickPanes('?biome=city')).toBe('shards');
		expect(pickPanes('?panes=round')).toBe('round');
		expect(pickPanes('?panes=ROUND')).toBe('round');
		expect(pickPanes('?panes=other')).toBe('shards');
	});
});
