import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Scene } from '@babylonjs/core/scene';
import { GLASS, Glass, type GlassCause } from '../../core/city/glass';
import type { GlassStep } from '../../core/city/glassSim';
import { STEP_MS } from '../../core/loop';
import type { Building, CityLayout, Part } from '../../core/city/layout';
import { Vector4 } from '@babylonjs/core/Maths/math';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { clearedGlassOf } from './clearedGlass';
import {
	CLEARED_LOOK,
	GLASS_LOOK,
	NO_INSIDE,
	OVERLAY_PULL,
	buildingOfPane,
	createGlassKit,
	holeOpen,
	paneFace,
	type GlassKit
} from './glassView';
import type { Vec3 } from '../../core/math';
import { createSeeMask, SEE_INWARD } from '../../core/city/seeMask';
import { SEED_STEPS } from './geometry';
import { CITY_LOOK } from './looks';
import { SHARD_POINTS, SHARDS } from '../../core/city/shards';
import { pickPanes } from '../../core/city/pick';
import { macrossCity } from '../../core/city/levels';
import { cityRelief, RELIEF } from '../../core/city/relief';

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
	],
	// No streets: a lot with no street doors (#732), so every shopfront pane is glass to break.
	streets: []
} as unknown as CityLayout;

/**
 * The kit with a run's glass beside it, as core breaks it (city/glassSim):
 * `hit` is the next step's hit, how many panes it breaks; `step` the fixed step
 * that says so, `shown` or held under MIA's freeze; `tick`, the frame too.
 */
function played(kit: GlassKit, lowPower = false) {
	const glass = new Glass(layout, { lowPower });
	let clock = 0;
	let said: GlassStep | undefined;
	const step = (shown = true) => {
		clock += STEP_MS;
		kit.step(shown ? STEP_MS : 0, said, clock);
		said = undefined;
	};
	return {
		hit(cause: GlassCause, at: Vec3, strength = 1): number {
			const n = glass.hit(cause, at, clock, strength);
			said = { broke: [...(said?.broke ?? []), ...glass.due(Infinity)] };
			return n;
		},
		step,
		tick(eye: Vec3, inside?: number) {
			step();
			return kit.frame(eye, inside);
		}
	};
}

describe('the glass, drawn', () => {
	it('draws nothing until something breaks, then at most three calls; a new run clears it', () => {
		const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower: false });
		const run = played(kit);
		const eye = { x: 40, y: 3, z: -30 };
		run.tick(eye);
		expect(kit.stats()).toMatchObject({ panes: 0, drawCalls: 0, triangles: 0 });
		const n = run.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		expect(n).toBeGreaterThan(0);
		let heard = 0;
		for (let t = 0; t < 1000; t += 16) heard += run.tick(eye).length;
		expect(heard).toBe(n);
		const mid = kit.stats();
		expect(mid.panes).toBe(n);
		expect(mid.shards).toBeGreaterThan(0);
		expect(mid.drawCalls).toBeLessThanOrEqual(3);
		for (let t = 0; t < 8000; t += 16) run.tick(eye);
		const after = kit.stats();
		// The shards are down: the panes stay broken, glitter on the pavement.
		expect(after).toMatchObject({ panes: n, shards: 0 });
		expect(after.glitter).toBeGreaterThan(0);
		kit.reset();
		run.tick(eye);
		expect(kit.stats()).toMatchObject({ panes: 0, shards: 0, glitter: 0, drawCalls: 0 });
	});

	it('a broken window gone through (#3389): one crash, more glass, its look an empty frame; whole again in a new run', () => {
		const scene = new Scene(new NullEngine());
		const kit = createGlassKit(scene, layout, CITY_LOOK, { lowPower: false });
		const glass = new Glass(layout, { lowPower: false });
		const eye = { x: 40, y: 3, z: -30 };
		/** Each drawn pane's look (its variant, or an empty frame's), by its slot, as last sent up. */
		const sent: number[] = [];
		const buffer = scene.getMeshByName('City broken glass')!.getVertexBuffer('pane')!;
		vi.spyOn(buffer, 'updateDirectly').mockImplementation((data, offset) => {
			Array.from(data as Float32Array).forEach((v, k) => (sent[offset + k] = v));
		});
		const looks = () => Array.from({ length: kit.stats().panes }, (_, k) => sent[k * 16 + 2]);
		glass.hit('slam', { x: 33, y: 2, z: -1 }, 0);
		const broke = glass.due(Infinity);
		kit.step(STEP_MS, { broke }, 5000);
		kit.frame(eye);
		for (let t = 0; t < 8000; t += 16) {
			kit.step(STEP_MS, undefined, 5000 + t);
			kit.frame(eye);
		}
		const was = looks();
		expect(was).toEqual(broke.map((b) => b.pane.variant));
		expect(kit.stats().shards).toBe(0);
		const pane = broke[1]!.pane;
		kit.step(STEP_MS, { broke: [], cleared: [pane] }, 14_000);
		const heard = kit.frame(eye);
		expect(heard).toHaveLength(1);
		expect(heard[0]).toMatchObject({ shop: pane.shop, building: 0 });
		expect(kit.stats().shards).toBeGreaterThan(0);
		expect(kit.stats().panes).toBe(broke.length);
		// That one alone: no crack, no rim, only the frame round it.
		expect(looks()).toEqual(was.map((v, k) => (k === 1 ? CLEARED_LOOK : v)));
		expect(clearedGlassOf(layout).of(0)).toEqual([pane]);
		// Not heard again.
		kit.step(STEP_MS, undefined, 14_016);
		expect(kit.frame(eye)).toHaveLength(0);
		// Another building's fall, then this one's: its place in the buffer goes with it.
		kit.fell(0);
		expect(kit.stats().panes).toBe(0);
		kit.reset();
		expect(clearedGlassOf(layout).of(0)).toEqual([]);
	});

	it('breaks on the fixed step only (#813): frames draw what the steps broke, however many', () => {
		const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower: false });
		const run = played(kit);
		const eye = { x: 40, y: 3, z: -30 };
		const n = run.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		// Frames with no step between (paused, a hit-stop) break nothing and move nothing.
		for (let i = 0; i < 100; i++) expect(kit.frame(eye)).toHaveLength(0);
		expect(kit.stats().panes).toBe(0);
		// A second's steps, then one frame: it draws and hears every break at once.
		for (let t = 0; t < 1000; t += 16) run.step();
		expect(kit.frame(eye)).toHaveLength(n);
		expect(kit.stats().panes).toBe(n);
		expect(kit.frame(eye)).toHaveLength(0);
	});

	it('takes the panes of a building that falls between a step and its frame down with it', () => {
		const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower: false });
		const run = played(kit);
		const eye = { x: 40, y: 3, z: -30 };
		const n = run.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		for (let t = 0; t < 1000; t += 16) run.step();
		kit.fell(0);
		// Still heard, as it broke before the fall; none left drawn.
		expect(kit.frame(eye)).toHaveLength(n);
		expect(kit.stats().panes).toBe(0);
	});

	it('holds its picture under MIA’s freeze (#460), and bursts what broke meanwhile once it is shown again (#2425)', () => {
		const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower: false });
		const run = played(kit);
		const eye = { x: 40, y: 3, z: -30 };
		const n = run.hit('slam', { x: 33, y: 2, z: -1 });
		for (let t = 0; t < 1000; t += STEP_MS) run.step(false);
		expect(kit.frame(eye)).toHaveLength(0);
		expect(kit.stats()).toMatchObject({ panes: 0, shards: 0 });
		expect(run.tick(eye)).toHaveLength(n);
		expect(kit.stats().panes).toBe(n);
	});

	it('holds its caps through a worst case: hit after hit all along a tower', () => {
		for (const lowPower of [false, true]) {
			const power = lowPower ? 'lowPower' : 'desktop';
			const kit = createGlassKit(new Scene(new NullEngine()), layout, CITY_LOOK, { lowPower });
			const run = played(kit, lowPower);
			const eye = { x: 60, y: 20, z: -60 };
			let peak = { shards: 0, glitter: 0, triangles: 0 };
			for (let k = 0; k < 40; k++) {
				run.hit('missile', { x: 3 * k, y: 2 + 2.5 * k, z: -2 });
				for (let t = 0; t < 10; t++) {
					run.tick(eye);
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

// #1291 (the city upgrade's slice 6): a broken pane's hole sits behind a real
// surround, the facade relief's head, sill, ledge, balcony or shopfront. Its
// overlay is unchanged; its pull toward the eye is checked against the
// surround's depth, on every facade and every kind of piece the relief puts
// round a pane: the overlay is always nearer the eye than the surround's back,
// and inside its opening, so a frame never clips the crack web.
describe('the broken pane behind its relief surround (#1291)', () => {
	const city = macrossCity(5);
	const pieces = cityRelief(city).filter((p) => p.pane);
	const pull = (d: number) =>
		Math.min(OVERLAY_PULL.max, OVERLAY_PULL.base + d * OVERLAY_PULL.perMetre);
	it("lies nearer the eye than every surround's back, inside its opening, on every facade and piece", () => {
		const seen = new Set<string>();
		for (const p of pieces) {
			const b = city.buildings[p.building]!;
			const facade = b.parts[p.part]!.facade;
			seen.add(`${facade}/${p.kind}`);
			const at = `${p.kind} on ${facade} building ${p.building}`;
			const pane = p.pane!;
			// Its opening: the pane along within the surround's run; the surround above or under it, never over it.
			expect(pane.along[0], at).toBeGreaterThanOrEqual(p.along[0] - 0.02);
			expect(pane.along[1], at).toBeLessThanOrEqual(p.along[1] + 0.02);
			expect(p.up[0] >= pane.up[1] - 0.02 || p.up[1] <= pane.up[0] + 0.02, at).toBe(true);
			// Eyes in front of the pane, near and far, square on and slantwise, in the
			// wall's frame (out of it, along it): the overlay, lifted off the pane and
			// slid toward the eye along its sight line, stays out past the surround's back.
			for (const range of [3, 20, 120, 600])
				for (const slant of [0, 0.8, 1.3]) {
					const eyeOut = Math.cos(slant) * range,
						eyeAlong = Math.sin(slant) * range;
					const d = Math.hypot(eyeOut - GLASS_LOOK.lift, eyeAlong);
					const k = pull(d) / d;
					const out = GLASS_LOOK.lift + (eyeOut - GLASS_LOOK.lift) * k;
					expect(out, `${at}, ${range} m at ${slant}`).toBeGreaterThan(RELIEF.off);
					expect(k, at).toBeLessThan(1);
				}
		}
		// Every facade a pane gets a surround on, and every kind of surround.
		const all = [...seen];
		for (const facade of ['grid', 'panel'])
			expect(
				all.some((k) => k.startsWith(`${facade}/`)),
				facade
			).toBe(true);
		for (const kind of ['head', 'sill', 'balcony', 'shop'])
			expect(
				all.some((k) => k.endsWith(`/${kind}`)),
				kind
			).toBe(true);
	}, 60_000);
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
		const run = played(kit);
		const n = run.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		expect(n).toBeGreaterThan(0);
		// The camera behind the wall, inside the building, its inside not drawn.
		const behind = { x: 33, y: 3, z: 2 };
		for (let t = 0; t < 200; t += 16) run.tick(behind);
		expect(kit.inside).toBe(NO_INSIDE);
		run.tick(behind, 0);
		expect(kit.inside).toBe(0);
		run.tick(behind);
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
		const run = played(kit);
		const n = run.hit('slam', { x: 33, y: 2, z: -1 }, 1);
		for (let t = 0; t < 400; t += 16) run.tick({ x: 40, y: 3, z: -30 });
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

describe('a broken pane is a hole onto the room behind it (#651: it was an opaque dark grey)', () => {
	// The test building's street face is z = 0, its out -z.
	const pane = { x: 33, z: 0, out: [0, -1] as const };

	it('is open where the wall glass round it is clear: its lot on the plan of insides drawn', () => {
		const mask = createSeeMask(layout);
		const seen = (x: number, z: number) => mask.at(x, z) > 127;
		// Every building inside on, this building not drawn yet: its glass is painted, so is the hole.
		expect(holeOpen(pane, seen)).toBe(false);
		mask.set(new Set([0]));
		expect(holeOpen(pane, seen)).toBe(true);
		mask.set(new Set());
		expect(holeOpen(pane, seen)).toBe(false);
	});

	it('is painted where the wall glass is painted: every building inside off', () => {
		expect(holeOpen(pane)).toBe(false);
	});

	const source = (panes: 'shards' | 'round', see: boolean) => {
		const scene = new Scene(new NullEngine());
		const plan = see
			? {
					texture: RawTexture.CreateLuminanceTexture(new Uint8Array(4), 2, 2, scene),
					rect: new Vector4(0, 0, 0.5, 0.5)
				}
			: null;
		createGlassKit(scene, layout, CITY_LOOK, { lowPower: false, panes, see: plan });
		const m = scene.getMaterialByName('City broken glass') as ShaderMaterial;
		const shader = m.shaderPath as { vertexSource: string; fragmentSource: string };
		return {
			...shader,
			defines: m.options.defines,
			textures: Object.keys((m as unknown as { _textures: object })._textures)
		};
	};

	it.each(['shards', 'round'] as const)(
		'draws nothing in the hole once it is open, from the street as from the room (%s)',
		(panes) => {
			const { fragmentSource, vertexSource } = source(panes, true);
			// The hole's branch: the room's face, or an open hole, discards before any colour.
			const hole = fragmentSource.slice(fragmentSource.indexOf('if (hole > 0.0)'));
			const branch = hole.slice(0, hole.indexOf('} else {'));
			expect(branch).toMatch(/if \(vRoom > 0\.5 \|\| isOpen\(\) > 0\.5\) discard;/);
			expect(branch.indexOf('discard')).toBeLessThan(branch.indexOf('color ='));
			// Read where the city's shader reads it for the wall's glass, from the wall the overlay lies proud of.
			expect(vertexSource).toContain(
				`vInward = position.xz - side.xy * ${SEE_INWARD + GLASS_LOOK.lift};`
			);
		}
	);

	it.each(['shards', 'round'] as const)(
		'reads the plan of insides drawn when every building inside is on, and only then (%s)',
		(panes) => {
			const off = source(panes, false);
			expect(off.defines).not.toContain('#define SEE');
			expect(off.textures).toHaveLength(0);
			const on = source(panes, true);
			expect(on.defines).toContain('#define SEE');
			expect(on.textures).toEqual(['seeMask']);
			expect(on.fragmentSource).toContain(
				'step(0.5, texture2D(seeMask, (vInward - seeRect.xy) * seeRect.zw).r)'
			);
		}
	);
});
