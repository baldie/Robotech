// The battle pods' legs (#653, #663), cut on the baked kit the game loads:
// src/core/foes/podGait's bonesOf over each SD figure's own mesh, as
// render/podRig weighs it at load.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { describe, expect, it } from 'vitest';
import { BONES, bonesOf, GLAUG_RIG } from '../../src/core/foes/podGait';

describe("the Glaug's cut on the baked figure (#663)", async () => {
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	const doc = await io.read('public/assets/kits/sd_macross/scene.glb');
	const prim = doc
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === 'glaug')!
		.getMesh()!
		.listPrimitives()[0]!;
	const positions = prim.getAttribute('POSITION')!.getArray()!;
	const parts = bonesOf(GLAUG_RIG, positions, prim.getIndices()!.getArray()!);
	const at = (i: number) => ({
		x: positions[i * 3]!,
		y: positions[i * 3 + 1]!,
		z: positions[i * 3 + 2]!
	});
	const of = (bone: string) => [...parts.keys()].filter((i) => BONES[parts[i]!] === bone).map(at);

	it('keeps its arms with the body: nothing forward of the knees above the shank moves with a leg', () => {
		for (let i = 0; i < parts.length; i++) {
			const p = at(i);
			// The shoulders, elbows and forearms hang here, beside the thighs and
			// forward of the knees; the gun hands forward of the shanks.
			const arm = (Math.abs(p.x) > 0.8 && p.y > 6 && p.z > -1.2) || (p.z > 2.6 && p.y > 3.9);
			if (arm) expect(BONES[parts[i]!], `${p.x} ${p.y} ${p.z}`).toBe('body');
		}
		// The gun hands reach 7 m forward; above its feet, no leg part passes 2.6 m.
		for (const bone of BONES.slice(1))
			for (const p of of(bone)) if (p.y > 3.9) expect(p.z).toBeLessThan(2.6);
	});

	it('gives each leg its thigh, shank and foot, each on its own side', () => {
		for (const [a, b] of [
			['thighA', 'thighB'],
			['shankA', 'shankB'],
			['footA', 'footB']
		] as const) {
			expect(of(a).length).toBeGreaterThan(20);
			for (const p of of(a)) expect(p.x).toBeGreaterThan(0);
			for (const p of of(b)) expect(p.x).toBeLessThan(0);
		}
		// The thigh hangs behind the hip, under the hull; the foot is on the street.
		for (const p of [...of('thighA'), ...of('thighB')]) {
			expect(p.z).toBeLessThan(-1.5);
			expect(p.y).toBeGreaterThan(7);
		}
		for (const p of [...of('footA'), ...of('footB')]) expect(p.y).toBeLessThan(3.4);
	});

	it('never tears a piece: vertices at one place move together', () => {
		const bone = new Map<string, number>();
		for (let i = 0; i < parts.length; i++) {
			const p = at(i);
			const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}`;
			const was = bone.get(key);
			if (was === undefined) bone.set(key, parts[i]!);
			else expect(parts[i]).toBe(was);
		}
	});
});
