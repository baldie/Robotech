// The Beta Fighter's model (#3252), as the game loads it: one body, three paints, engine glow.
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
import { engines } from './alphaPreview';
import { BETA_PAINTS, BETA_URL, createBetaModel, loadBeta, type BetaPaint } from './betaModel';
import { isCityHazed } from './hazePlugin';

const FILE = `public${BETA_URL}`;
const open: Scene[] = [];
afterAll(() => open.forEach((scene) => scene.getEngine().dispose()));

async function beta(paint: BetaPaint) {
	// Its decoders, and files read from disk.
	await loadInBabylon(FILE);
	const scene = new Scene(new NullEngine());
	open.push(scene);
	const model = createBetaModel(scene, await loadBeta(scene, paint, FILE), paint);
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

describe('the Beta Fighter’s model', () => {
	it.each(BETA_PAINTS)('%s is the body in its own paint plus engine lights', async (paint) => {
		const { scene, model, mesh } = await beta(paint);
		expect(model.meshes.map((m) => m.name.split(' ').at(-1)).sort()).toEqual([
			'body',
			`engines${paint}`
		]);
		const sheet = (m: AbstractMesh) => (m.material as PBRMaterial).albedoTexture;
		expect(sheet(mesh('body'))?.name).toContain(paint);
		expect((mesh(`engines${paint}`).material as StandardMaterial).diffuseTexture).toBe(
			sheet(mesh('body'))
		);
		for (const m of model.meshes) expect(isCityHazed(m.material!)).toBe(true);
		expect(isCraftCel(mesh('body').material)).toBe(true);
		expect(auditShadows(scene)).toEqual([]);
	});

	it('is canon’s wingspan, stands level on all its wheels, and is the same on both sides', async () => {
		const { mesh } = await beta('Blue');
		const body = corners(mesh('body'));
		const [x, y, z] = [0, 1, 2].map((a) => span(body, a)) as [
			readonly [number, number],
			readonly [number, number],
			readonly [number, number]
		];
		expect(x[1] - x[0]).toBeCloseTo(19.5, 1);
		expect(y[0]).toBeCloseTo(0, 2);
		expect(y[1]).toBeCloseTo(4.86, 1);
		expect(z[1] - z[0]).toBeCloseTo(10.33, 1);
		expect(x[0] + x[1]).toBeCloseTo(0, 2);
		// The nose wheels ahead, and the main ones each side behind.
		const down = body.filter((p) => p[1]! < 0.04);
		expect(down.some((p) => p[2]! > 2.5 && Math.abs(p[0]!) < 0.6)).toBe(true);
		for (const side of [-1, 1])
			expect(down.some((p) => p[2]! < -1.2 && p[0]! * side > 1.2)).toBe(true);
	});

	it('draws its engines only while they burn', async () => {
		const { model, mesh } = await beta('Red');
		expect(mesh('enginesRed').isVisible).toBe(false);
		model.glow('enginesRed', engines('burn', 0.5));
		expect(mesh('enginesRed').isVisible).toBe(true);
	});
});
