// The battle pods' legs (#653, #663), cut on the baked kit the game loads:
// src/core/foes/podGait's bonesOf over each SD figure's own mesh, as
// render/podRig weighs it at load.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { describe, expect, it } from 'vitest';
import {
	BATTLESUIT_RIG,
	BONES,
	bonesOf,
	createPodPose,
	GLAUG_RIG,
	legOf,
	MIRIYA_WALK,
	podPose,
	REGULT_RIG,
	type PodRig
} from '../../src/core/foes/podGait';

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

describe("the Male Power Armor's cut on the baked figure (#2047)", async () => {
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	const doc = await io.read('public/assets/kits/sd_macross/scene.glb');
	const prim = doc
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === 'battlesuit')!
		.getMesh()!
		.listPrimitives()[0]!;
	const positions = prim.getAttribute('POSITION')!.getArray()!;
	const parts = bonesOf(BATTLESUIT_RIG, positions, prim.getIndices()!.getArray()!);
	const at = (i: number) => ({
		x: positions[i * 3]!,
		y: positions[i * 3 + 1]!,
		z: positions[i * 3 + 2]!
	});
	const of = (bone: string) => [...parts.keys()].filter((i) => BONES[parts[i]!] === bone).map(at);

	it('keeps its left arm, its gun and both hands with the body', () => {
		for (let i = 0; i < parts.length; i++) {
			const p = at(i);
			// The left forearm and gun hang outside the left leg; the hands reach forward of the knees.
			const arm = p.x < -3.5 && p.y > 3.5;
			const hand = p.z > 3 && p.y > 3.7;
			if (arm || hand) expect(BONES[parts[i]!], `${p.x} ${p.y} ${p.z}`).toBe('body');
		}
	});

	it('gives each leg its thigh, shank and foot, each on its own side, in order down the leg', () => {
		for (const [a, b] of [
			['thighA', 'thighB'],
			['shankA', 'shankB'],
			['footA', 'footB']
		] as const) {
			// Low-poly: a shank is a dozen or so corners.
			expect(of(a).length).toBeGreaterThan(10);
			expect(of(b).length).toBeGreaterThan(10);
			for (const p of of(a)) expect(p.x).toBeGreaterThan(0);
			for (const p of of(b)) expect(p.x).toBeLessThan(0);
		}
		for (const p of [...of('thighA'), ...of('thighB')]) expect(p.y).toBeGreaterThanOrEqual(3.7);
		for (const p of [...of('shankA'), ...of('shankB')]) {
			expect(p.y).toBeLessThan(3.7);
			expect(p.y).toBeGreaterThanOrEqual(2.15);
		}
		for (const p of [...of('footA'), ...of('footB')]) expect(p.y).toBeLessThan(2.15);
	});

	it('plants both soles flat on the street from heel to toe when standing still (#2158)', () => {
		const pose = podPose(BATTLESUIT_RIG, MIRIYA_WALK, true, 0, 0, 9, createPodPose());
		const turnYZ = (p: { y: number; z: number }, about: { y: number; z: number }, t: number) => {
			const dy = p.y - about.y;
			const dz = p.z - about.z;
			return {
				y: about.y + dy * Math.cos(t) - dz * Math.sin(t),
				z: about.z + dy * Math.sin(t) + dz * Math.cos(t)
			};
		};
		for (const [side, boneName] of [
			[0, 'footA'],
			[1, 'footB']
		] as const) {
			const leg = legOf(BATTLESUIT_RIG, side);
			const [thigh, shank, foot] = pose.turns.slice(side * 3, side * 3 + 3) as [
				number,
				number,
				number
			];
			const kneeNow = turnYZ(leg.knee, leg.hip, thigh);
			const ankleNow = turnYZ(turnYZ(leg.ankle, leg.hip, thigh), kneeNow, shank);
			const posed = of(boneName).map((p) => {
				const p1 = turnYZ(p, leg.hip, thigh);
				const p2 = turnYZ(p1, kneeNow, shank);
				const p3 = turnYZ(p2, ankleNow, foot);
				return { y: p3.y + pose.lift, z: p3.z };
			});
			const heelMin = Math.min(...posed.filter((p) => p.z < ankleNow.z).map((p) => p.y));
			const toeMin = Math.min(...posed.filter((p) => p.z >= ankleNow.z).map((p) => p.y));
			expect(Math.abs(heelMin - toeMin), `${boneName} heel=${heelMin} toe=${toeMin}`).toBeLessThan(
				0.1
			);
			expect(Math.abs(heelMin), `${boneName} heel height`).toBeLessThan(0.1);
			expect(Math.abs(toeMin), `${boneName} toe height`).toBeLessThan(0.1);
		}
	});
});

// #1154: a red knob on the Glaug's left shin was bound to the body, so it hung
// in the air while the leg stepped under it; the Regult's left knee likewise.
describe('every pod figure: nothing on a leg moves with the body (#1154)', async () => {
	const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
		'draco3d.decoder': await draco3d.createDecoderModule()
	});
	const doc = await io.read('public/assets/kits/sd_macross/scene.glb');
	const figures = (
		[
			['glaug', GLAUG_RIG],
			['regult', REGULT_RIG],
			['battlesuit', BATTLESUIT_RIG]
		] as const
	).map(([name, rig]) => {
		const prim = doc
			.getRoot()
			.listNodes()
			.find((n) => n.getName() === name)!
			.getMesh()!
			.listPrimitives()[0]!;
		return {
			name,
			rig: rig as PodRig,
			positions: prim.getAttribute('POSITION')!.getArray()!,
			indices: prim.getIndices()!.getArray()!
		};
	});

	/** Each vertex's centre as the rig binds it: its piece's box centre (whole rigs), else itself. */
	function centres(rig: PodRig, positions: ArrayLike<number>, indices: ArrayLike<number>) {
		const n = positions.length / 3;
		const id = new Map<string, number>();
		const at = Int32Array.from({ length: n }, (_, i) => {
			const key = [0, 1, 2].map((k) => Math.round(positions[i * 3 + k]! * 1000)).join();
			if (!id.has(key)) id.set(key, id.size);
			return id.get(key)!;
		});
		const up = Int32Array.from({ length: id.size }, (_, i) => i);
		const root = (i: number): number => (up[i] === i ? i : (up[i] = root(up[i]!)));
		if (rig.whole)
			for (let t = 0; t < indices.length; t += 3)
				for (const k of [1, 2]) up[root(at[indices[t + k]!]!)] = root(at[indices[t]!]!);
		const box = new Map<number, number[]>();
		for (let i = 0; i < n; i++) {
			const b = box.get(root(at[i]!)) ?? [
				Infinity,
				Infinity,
				Infinity,
				-Infinity,
				-Infinity,
				-Infinity
			];
			for (let k = 0; k < 3; k++) {
				b[k] = Math.min(b[k]!, positions[i * 3 + k]!);
				b[k + 3] = Math.max(b[k + 3]!, positions[i * 3 + k]!);
			}
			box.set(root(at[i]!), b);
		}
		return Array.from({ length: n }, (_, i) => {
			const b = box.get(root(at[i]!))!;
			return { x: (b[0]! + b[3]!) / 2, y: (b[1]! + b[4]!) / 2, z: (b[2]! + b[5]!) / 2 };
		});
	}

	/** Under the knee: below its pivot and its cut, where only the shank and foot are. */
	const underKnee = (rig: PodRig, p: { x: number; y: number }) =>
		p.y < Math.min(rig.kneeCut, legOf(rig, p.x > 0 ? 0 : 1).knee.y);

	const kept = (rig: PodRig, p: { x: number; y: number; z: number }) =>
		!!rig.keep?.some(
			(b) =>
				p.x >= b.x[0] &&
				p.x <= b.x[1] &&
				p.y >= b.y[0] &&
				p.y <= b.y[1] &&
				p.z >= b.z[0] &&
				p.z <= b.z[1]
		);

	it.each(figures)(
		"binds every part under the knee to its own side's shank or foot, but what the rig keeps ($name)",
		({ rig, positions, indices }) => {
			const parts = bonesOf(rig, positions, indices);
			const at = centres(rig, positions, indices);
			for (let i = 0; i < parts.length; i++) {
				const c = at[i]!;
				const side = c.x > 0 ? 0 : 1;
				if (!underKnee(rig, c) || kept(rig, c)) continue;
				const ok = side === 0 ? ['shankA', 'footA'] : ['shankB', 'footB'];
				expect(ok, `${positions[i * 3]} ${positions[i * 3 + 1]} ${positions[i * 3 + 2]}`).toContain(
					BONES[parts[i]!]
				);
			}
		}
	);

	it.each(figures)(
		'binds each leg part under its hip, and leaves nothing of the leg on the body ($name)',
		({ rig, positions, indices }) => {
			const parts = bonesOf(rig, positions, indices);
			const at = centres(rig, positions, indices);
			for (let i = 0; i < parts.length; i++) {
				const c = at[i]!;
				const bone = BONES[parts[i]!]!;
				if (bone === 'body') {
					// Under the hip cut, the body is what the rig keeps or the guns under its front.
					if (c.y < rig.hipCut)
						expect(kept(rig, c) || (c.y >= rig.kneeCut && c.z > rig.front)).toBe(true);
					continue;
				}
				const leg = legOf(rig, bone.endsWith('A') ? 0 : 1);
				expect(c.y).toBeLessThan(leg.hip.y);
				if (!bone.startsWith('thigh')) expect(c.y).toBeLessThan(leg.knee.y + 1);
			}
		}
	);

	it.each(figures)(
		'moves no leg part when the hull leans over its standing legs ($name)',
		({ rig, positions, indices }) => {
			const parts = bonesOf(rig, positions, indices);
			const at = centres(rig, positions, indices);
			// The hull tips 0.2 rad about its hips, the legs holding the street.
			const hip = rig.leg.hip;
			for (let i = 0; i < parts.length; i++) {
				const [y, z] = [positions[i * 3 + 1]!, positions[i * 3 + 2]!];
				const c = at[i]!;
				if (!underKnee(rig, c) || kept(rig, c)) continue;
				const moved =
					parts[i] === 0
						? Math.hypot(
								(y - hip.y) * (Math.cos(0.2) - 1) - (z - hip.z) * Math.sin(0.2),
								(y - hip.y) * Math.sin(0.2) + (z - hip.z) * (Math.cos(0.2) - 1)
							)
						: 0;
				expect(moved).toBe(0);
			}
		}
	);
});
