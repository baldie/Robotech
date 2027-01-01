import { readFileSync } from 'node:fs';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SEAT_COLOURS } from '../core/livery/colours';
import {
	accentCraft,
	accentLinearRgb,
	craftAccentOf,
	isYellowAccent,
	RED_TRIM,
	RED_TRIM_PAINT,
	redTrimIn
} from './craftAccent';
import { celCraft, isCraftCel } from './craftCel';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

function part(name: string, material: PBRMaterial, vertexColours?: number[]): Mesh {
	const mesh = new Mesh(name, scene);
	mesh.setVerticesData(VertexBuffer.PositionKind, [0, 0, 0, 1, 0, 0, 0, 1, 0]);
	if (vertexColours) mesh.setVerticesData(VertexBuffer.ColorKind, vertexColours);
	mesh.material = material;
	return mesh;
}

describe("the Veritech's multiplayer yellow accent recolour (#3649)", () => {
	it('matches only the yellow painted accent materials on the real battloid glTF', () => {
		const gltf = JSON.parse(
			readFileSync('public/assets/vermillion/battloid/scene.gltf', 'utf8')
		) as {
			materials: {
				name: string;
				pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: unknown };
			}[];
		};
		const matched: string[] = [];
		for (const mat of gltf.materials) {
			const pbr = mat.pbrMetallicRoughness;
			if (!pbr?.baseColorFactor || pbr.baseColorTexture) continue;
			const [r, g, b] = pbr.baseColorFactor as [number, number, number];
			if (isYellowAccent({ r, g, b })) matched.push(mat.name);
		}
		expect(matched.sort()).toEqual(['Pilot_COLOR.005', 'Pilot_COLOR.006', 'Yellow.001']);
	});

	it('converts every seat colour and generated hex to linear RGB, rejecting invalid strings', () => {
		for (const { hex } of SEAT_COLOURS) {
			const rgb = accentLinearRgb(hex);
			expect(rgb, hex).not.toBeNull();
			for (const c of rgb!) {
				expect(c).toBeGreaterThanOrEqual(0);
				expect(c).toBeLessThanOrEqual(1);
			}
		}
		expect(accentLinearRgb('#38b8b0')).not.toBeNull();
		// Blue sRGB (#2f6fe0) in linear space has dominant blue and low red.
		const blue = accentLinearRgb('#2f6fe0')!;
		expect(blue[2]).toBeGreaterThan(0.6);
		expect(blue[0]).toBeLessThan(0.1);
		expect(accentLinearRgb('')).toBeNull();
		expect(accentLinearRgb('blue')).toBeNull();
	});

	it('attaches only to yellow flat paints, preserving white hull, black trim, red lights, visor, decals and glass', () => {
		const yellow = new PBRMaterial('Pilot_COLOR.006', scene);
		yellow.albedoColor = new Color3(0.839, 0.745, 0.01);
		const legYellow = new PBRMaterial('Pilot_COLOR.005', scene);
		legYellow.albedoColor = new Color3(0.672, 0.604, 0.01);
		const hull = new PBRMaterial('Aircraft_BASE_color.010', scene);
		hull.albedoColor = new Color3(0.8, 0.8, 0.8);
		const red = new PBRMaterial('Red.001', scene);
		red.albedoColor = new Color3(0.8, 0.008, 0.005);
		const visor = new PBRMaterial('Material.002', scene);
		visor.albedoColor = new Color3(0.018, 0.8, 0.055);
		const tan = new PBRMaterial('Skin.002', scene);
		tan.albedoColor = new Color3(0.869, 0.821, 0.57);
		const decal = new PBRMaterial('housing2.004_5', scene);
		decal.albedoColor = new Color3(0.839, 0.745, 0.01);
		decal.albedoTexture = new Texture(null, scene);
		const glass = new PBRMaterial('Window.008', scene);
		glass.albedoColor = new Color3(0.839, 0.745, 0.01);
		glass.alpha = 0.25;

		const meshes = [
			part('chest', yellow),
			part('shin', legYellow),
			part('hull', hull),
			part('light', red),
			part('visor', visor),
			part('missile', tan),
			part('roundel', decal),
			part('canopy', glass)
		];
		accentCraft(meshes, '#2f6fe0');

		expect(craftAccentOf(yellow)).toBe('#2f6fe0');
		expect(craftAccentOf(legYellow)).toBe('#2f6fe0');
		expect(craftAccentOf(hull)).toBeNull();
		expect(craftAccentOf(red)).toBeNull();
		expect(craftAccentOf(visor)).toBeNull();
		expect(craftAccentOf(tan)).toBeNull();
		expect(craftAccentOf(decal)).toBeNull();
		expect(craftAccentOf(glass)).toBeNull();
		// Original albedoColor is never mutated.
		expect(yellow.albedoColor.equals(new Color3(0.839, 0.745, 0.01))).toBe(true);
	});

	it('also attaches to vertex-coloured untextured paints (lite model) and coexists with CraftCel', () => {
		const lite = new PBRMaterial('Aircraft_BASE_color.010', scene);
		lite.albedoColor = Color3.White();
		const mesh = part(
			'wing',
			lite,
			[0.839, 0.745, 0.01, 1, 0.8, 0.8, 0.8, 1, 0.013, 0.013, 0.013, 1]
		);
		accentCraft([mesh], '#3aa655');
		celCraft([mesh]);
		expect(craftAccentOf(lite)).toBe('#3aa655');
		expect(isCraftCel(lite)).toBe(true);
		const accent = lite.pluginManager!.getPlugin('CraftAccent')!;
		const cel = lite.pluginManager!.getPlugin('CraftCel')!;
		expect(accent.priority).toBeLessThan(cel.priority);
		expect(accent.getCustomCode('fragment')).toHaveProperty('CUSTOM_FRAGMENT_BEFORE_LIGHTS');
		expect(cel.getCustomCode('fragment')).toHaveProperty(
			'CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION'
		);
	});

	it('leaves single-player untouched when null, updates in place, and restores yellow on null', () => {
		const yellow = new PBRMaterial('Pilot_COLOR.006', scene);
		yellow.albedoColor = new Color3(0.839, 0.745, 0.01);
		const mesh = part('chest', yellow);

		// Single-player: attaches nothing.
		accentCraft([mesh], null);
		expect(yellow.pluginManager?.getPlugin('CraftAccent')).toBeFalsy();

		// Multiplayer join, then colour update, then back to single-player: one plugin reused.
		accentCraft([mesh], '#d8322c');
		expect(craftAccentOf(yellow)).toBe('#d8322c');
		accentCraft([mesh], '#8a4fd6');
		expect(craftAccentOf(yellow)).toBe('#8a4fd6');
		expect(yellow.pluginManager!._plugins.filter((p) => p.name === 'CraftAccent')).toHaveLength(1);
		accentCraft([mesh], null);
		expect(craftAccentOf(yellow)).toBeNull();
	});

	it('changes the red of the white and red sheet, and there alone: today’s Veritech keeps its yellow rule (#4281)', () => {
		const sheet = new PBRMaterial(RED_TRIM_PAINT, scene);
		sheet.albedoTexture = new Texture(null, scene);
		const lamps = new PBRMaterial('Vf1jLamps', scene);
		lamps.albedoTexture = new Texture(null, scene);
		const yellow = new PBRMaterial('Pilot_COLOR.006', scene);
		yellow.albedoColor = new Color3(0.839, 0.745, 0.01);
		accentCraft([part('hull', sheet), part('lamps', lamps), part('chest', yellow)], '#2f6fe0');
		expect([sheet, lamps, yellow].map(craftAccentOf)).toEqual(['#2f6fe0', null, '#2f6fe0']);
		const rule = (m: PBRMaterial) => {
			const defines = { CRAFTACCENT: false, CRAFTACCENTRED: false };
			m.pluginManager!.getPlugin('CraftAccent')!.prepareDefines(
				defines as never,
				scene,
				part('any', m)
			);
			return defines;
		};
		expect(rule(sheet)).toEqual({ CRAFTACCENT: true, CRAFTACCENTRED: true });
		expect(rule(yellow)).toEqual({ CRAFTACCENT: true, CRAFTACCENTRED: false });
	});

	it('mixes a stripe’s edge again in the new colour, so a blue stripe has no pink rim (#4281)', () => {
		const blue = accentLinearRgb('#2f6fe0')!;
		const { white, red, rest } = RED_TRIM;
		for (const share of [0.25, 0.5, 0.75, 1])
			for (const shade of [1, 0.4]) {
				const blend = (r: number, w = white) => shade * (w + (r - w) * share);
				const now = redTrimIn([blend(red), blend(rest), blend(rest)], blue);
				blue.forEach((c, i) => expect(now[i]).toBeCloseTo(blend(c), 2));
			}
		expect(redTrimIn([white, white, white], blue)).toEqual([white, white, white]);
		expect(redTrimIn([0, 0, 0], blue)).toEqual([0, 0, 0]);
	});
});
