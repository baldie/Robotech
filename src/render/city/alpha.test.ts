// The Alpha Fighter's model (#3251), as the game loads it: one body, three heads and paints.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import {
	ALPHA_PAINTS,
	ALPHA_URL,
	createAlphaModel,
	loadAlpha,
	type AlphaPaint
} from './alphaModel';
import { ACTS, engines, type AlphaAct } from './alphaPreview';
import { isCityHazed } from './hazePlugin';

const FILE = `public${ALPHA_URL}`;
const open: Scene[] = [];
afterAll(() => open.forEach((scene) => scene.getEngine().dispose()));

async function alpha(paint: AlphaPaint) {
	// Its decoders, and files read from disk.
	await loadInBabylon(FILE);
	const scene = new Scene(new NullEngine());
	open.push(scene);
	const model = createAlphaModel(scene, await loadAlpha(scene, paint, FILE), paint);
	return { scene, model, mesh: (end: string) => model.meshes.find((m) => m.name.endsWith(end))! };
}
const corners = (mesh: AbstractMesh) => {
	const at = mesh.getVerticesData(VertexBuffer.PositionKind)!;
	return Array.from({ length: at.length / 3 }, (_, i) => [
		at[i * 3]!,
		at[i * 3 + 1]!,
		at[i * 3 + 2]!
	]);
};
const span = (all: number[][], a: number) => {
	const own = all.map((p) => p[a]!);
	return [Math.min(...own), Math.max(...own)] as const;
};

describe('the Alpha Fighter’s model', () => {
	it.each(ALPHA_PAINTS)('%s is the body and its own head, both in its own paint', async (paint) => {
		const { scene, model, mesh } = await alpha(paint);
		expect(model.meshes.map((m) => m.name.split(' ').at(-1)).sort()).toEqual(
			['body', 'engines', `head${paint}`].sort()
		);
		const sheet = (m: AbstractMesh) => (m.material as PBRMaterial).albedoTexture;
		expect(sheet(mesh('body'))?.name).toContain(paint);
		expect(sheet(mesh('body'))).toBe(sheet(mesh(`head${paint}`)));
		expect((mesh('engines').material as StandardMaterial).diffuseTexture).toBe(sheet(mesh('body')));
		for (const m of model.meshes) expect(isCityHazed(m.material!)).toBe(true);
		expect(isCraftCel(mesh('body').material)).toBe(true);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('is canon’s length, stands 3.78 m high on its wheels (#4336), and is the same on both sides', async () => {
		const { mesh } = await alpha('Red');
		const body = corners(mesh('body'));
		const [x, y, z] = [0, 1, 2].map((a) => span(body, a)) as [
			readonly [number, number],
			readonly [number, number],
			readonly [number, number]
		];
		expect(z[1] - z[0]).toBeCloseTo(10.25, 1);
		expect(y[0]).toBeCloseTo(0, 2);
		expect(y[1]).toBeCloseTo(3.78, 1);
		expect(x[0] + x[1]).toBeCloseTo(0, 2);
		// Three wheels' width apart on the ground: one ahead in the middle, one each side behind.
		const down = body.filter((p) => p[1]! < 0.03);
		expect(down.some((p) => p[2]! > 2 && Math.abs(p[0]!) < 0.3)).toBe(true);
		for (const side of [-1, 1]) expect(down.some((p) => p[2]! < -2 && p[0]! * side > 1)).toBe(true);
	});

	it('has each head folded under its nose: the red’s and green’s fins hang, the blue has none', async () => {
		const hangs = async (paint: AlphaPaint) => {
			const { mesh } = await alpha(paint);
			const head = corners(mesh(`head${paint}`));
			const [back, front] = span(head, 2);
			expect(back).toBeGreaterThan(0.5);
			expect(front).toBeLessThan(2.3);
			return span(head, 1)[0];
		};
		const [red, blue, green] = [await hangs('Red'), await hangs('Blue'), await hangs('Green')];
		expect(blue - red).toBeGreaterThan(0.35);
		expect(red - green).toBeGreaterThan(0.1);
	});

	it('burns its engines a while and lets them go out, with no jump between', () => {
		const acts = Object.keys(ACTS) as AlphaAct[];
		expect(engines('parked', 0.5)).toBe(0);
		expect(engines('burn', 0.5)).toBeGreaterThan(0.8);
		acts.forEach((act, n) =>
			expect(engines(act, 1)).toBeCloseTo(engines(acts[(n + 1) % acts.length]!, 0), 1)
		);
	});

	it('draws its engines only while they burn', async () => {
		const { model, mesh } = await alpha('Green');
		expect(mesh('engines').isVisible).toBe(false);
		model.glow('engines', engines('burn', 0.5));
		expect(mesh('engines').isVisible).toBe(true);
	});
});
