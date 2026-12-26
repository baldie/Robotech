// The Invid Scout as the game loads it (#3119): the baked file in public/,
// through Babylon's own loader, skinned and measured as it moves.
import { readFileSync } from 'node:fs';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { SCOUT } from '../../core/earth/scout';
import { isCraftCel } from '../craftCel';
import { auditShadows } from '../shadowPolicy';
import { hazePluginOf, isCityHazed } from './hazePlugin';
import {
	createScoutModel,
	loadScout,
	SCOUT_JOINTS,
	SCOUT_URL,
	type ScoutJoint,
	type ScoutModel
} from './scoutModel';
import {
	ACTS,
	pickScoutAt,
	pickScouts,
	pickScoutShow,
	poseAt,
	showing,
	strike,
	type Act
} from './scoutShow';

const FILE = `public${SCOUT_URL}`;

/** Every corner where it is drawn (m), and the joint that holds it. */
function corners(mesh: AbstractMesh): { at: Vector3[]; joint: string[] } {
	mesh.computeWorldMatrix(true);
	mesh.skeleton!.prepare(true);
	const p = mesh.getPositionData(true)!;
	const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
	const at: Vector3[] = [];
	const joint: string[] = [];
	for (let i = 0; i < p.length / 3; i++) {
		at.push(Vector3.TransformCoordinates(Vector3.FromArray(p, i * 3), mesh.getWorldMatrix()));
		joint.push(mesh.skeleton!.bones[by[i * 4]!]!.name);
	}
	return { at, joint };
}

function box(points: readonly Vector3[]) {
	const lo = new Vector3(Infinity, Infinity, Infinity);
	const hi = new Vector3(-Infinity, -Infinity, -Infinity);
	for (const p of points) {
		lo.minimizeInPlace(p);
		hi.maximizeInPlace(p);
	}
	return { lo, hi };
}

describe('the Invid Scout, drawn (#3119)', () => {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	let file: AssetContainer;
	let model: ScoutModel;
	const shell = () => model.meshes.find((m) => m !== model.eye)!;
	const still = () => strike(model, poseAt('stand', 0));

	beforeAll(async () => {
		// The pipeline's loader sets the decoders to the local ones: no network.
		await loadInBabylon(FILE);
		file = await loadScout(scene, `data:;base64,${readFileSync(FILE).toString('base64')}`);
		model = createScoutModel(scene, file);
	});
	afterAll(() => engine.dispose());

	it('is two draws, its shell and its eye, on one skeleton, in cel bands, and casts', () => {
		expect(model.meshes).toHaveLength(2);
		for (const mesh of model.meshes) {
			expect(mesh.subMeshes).toHaveLength(1);
			expect(mesh.morphTargetManager).toBeNull();
			expect(mesh.skeleton!.bones).toHaveLength(SCOUT_JOINTS.length);
		}
		expect(isCraftCel(shell().material)).toBe(true);
		for (const mesh of model.meshes) expect(isCityHazed(mesh.material!)).toBe(true);
		// The haze by the name each paint's shader gives its finished colour.
		const hazes = (mesh: AbstractMesh) =>
			hazePluginOf(mesh.material!)!.getCustomCode('fragment')!['CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR'];
		expect(hazes(shell())).toContain('finalColor.rgb = mix(finalColor.rgb');
		expect(hazes(model.eye)).toContain('\tcolor.rgb = mix(color.rgb');
		expect(auditShadows(scene)).toEqual([]);
	});

	it('stands on the ground, 2.5 m high and near canon’s width and depth', () => {
		still();
		const { lo, hi } = box(model.meshes.flatMap((m) => corners(m).at));
		expect(lo.y).toBeCloseTo(0, 2);
		expect(hi.y).toBeCloseTo(SCOUT.size.y, 2);
		// Taller on its legs since it stands on flat feet (#3186), so at one height it is narrower.
		expect(hi.x - lo.x).toBeGreaterThan(SCOUT.size.x * 0.85);
		expect(hi.x - lo.x).toBeLessThanOrEqual(SCOUT.size.x);
		// ...and its claws folded in before it, not reaching (#3176), shorter too.
		expect(hi.z - lo.z).toBeGreaterThan(SCOUT.size.z * 0.78);
		expect(hi.z - lo.z).toBeLessThanOrEqual(SCOUT.size.z);
		expect(lo.x).toBeCloseTo(-hi.x, 2);
	});

	it('holds its claws like a crab’s: elbows high and wide, tips low and near the middle (#3176)', () => {
		still();
		const { at, joint } = corners(shell());
		const of = (name: ScoutJoint) => at.filter((_, i) => joint[i] === name);
		const claw = of('Claw.L').sort((a, b) => a.y - b.y);
		const some = Math.ceil(claw.length / 20);
		const middle = (points: readonly Vector3[]) => {
			const { lo, hi } = box(points);
			return Vector3.Center(lo, hi);
		};
		const [tip, elbow] = [middle(claw.slice(0, some)), middle(claw.slice(-some))];
		expect(elbow.y).toBeGreaterThan(tip.y + 1.2);
		expect(Math.abs(elbow.x)).toBeGreaterThan(Math.abs(tip.x) + 0.6);
		expect(Math.abs(elbow.x)).toBeGreaterThan(box(of('Body')).hi.x);
		expect(claw[0]!.y).toBeGreaterThan(0.2);
		// A small gap between them, the thumbs on its two sides.
		const gap = Math.min(...of('Thumb.L').map((p) => Math.abs(p.x)));
		expect(gap).toBeGreaterThan(0.02);
		expect(gap).toBeLessThan(0.2);
	});

	it('has a heel on the ground in the same grey as its toe, under a red shin (#3186)', () => {
		still();
		const { at, joint } = corners(shell());
		const uv = shell().getVerticesData(VertexBuffer.UVKind)!;
		const paints = (name: ScoutJoint, where: (p: Vector3) => boolean) =>
			new Set(at.flatMap((p, i) => (joint[i] === name && where(p) ? [uv[i * 2]!.toFixed(2)] : [])));
		const toe = paints('Foot.L', () => true);
		expect(toe.size).toBe(1);
		expect(paints('Shin.L', (p) => p.y < 0.03)).toEqual(toe);
		expect(paints('Shin.L', (p) => p.y > 0.9)).not.toEqual(toe);
	});

	it('has one eye, in the middle of its front', () => {
		still();
		const { lo, hi } = box(corners(model.eye).at);
		expect((lo.x + hi.x) / 2).toBeCloseTo(0, 2);
		expect(hi.z).toBeGreaterThan(0.3);
		expect(lo.y).toBeGreaterThan(1.4);
		expect(hi.y - lo.y).toBeGreaterThan(0.12);
	});

	it('has no holes: every piece is closed, or its open edge lies against a neighbour', () => {
		still();
		const { at, joint } = corners(shell());
		const index = shell().getIndices()!;
		// One name a place: the file splits a corner where paint or light does.
		const names = new Map<string, number>();
		const place = at.map((p, i) => {
			const key = `${joint[i]} ${[p.x, p.y, p.z].map((v) => Math.round(v * 500)).join()}`;
			if (!names.has(key)) names.set(key, names.size);
			return names.get(key)!;
		});
		const seen = new Map<string, { n: number; mid: Vector3; joint: string }>();
		for (let t = 0; t < index.length; t += 3)
			for (const [a, b] of [
				[0, 1],
				[1, 2],
				[2, 0]
			] as const) {
				const [i, j] = [index[t + a]!, index[t + b]!];
				if (place[i] === place[j]) continue;
				const key = [place[i]!, place[j]!].sort((x, y) => x - y).join();
				const e = seen.get(key) ?? { n: 0, mid: Vector3.Center(at[i]!, at[j]!), joint: joint[i]! };
				e.n++;
				seen.set(key, e);
			}
		// Only the pieces glued to another were cut away underneath it.
		const cut = new Set(['Body', 'Claw.L', 'Claw.R', 'Shin.L', 'Shin.R']);
		const open = [...seen.values()].filter((e) => e.n === 1);
		expect(open.filter((e) => !cut.has(e.joint)).length).toBeLessThan(12);
	});

	it('moves each joint alone: what it carries goes, whole, and nothing else stirs', () => {
		still();
		const before = corners(shell());
		const under: Partial<Record<string, readonly string[]>> = {
			Arm: ['Arm', 'Claw', 'Thumb'],
			Claw: ['Claw', 'Thumb'],
			Thumb: ['Thumb'],
			Thigh: ['Thigh', 'Knee', 'Shin', 'Foot'],
			Knee: ['Knee', 'Shin', 'Foot'],
			Shin: ['Shin', 'Foot'],
			Foot: ['Foot']
		};
		for (const name of SCOUT_JOINTS) {
			if (name === 'Body' || name === 'Eye') continue;
			still();
			model.turn(name, 0.3);
			const after = corners(shell());
			const [part, side] = name.split('.') as [string, string];
			const carried = new Set(under[part]!.map((p) => `${p}.${side}`));
			let most = 0;
			after.at.forEach((p, i) => {
				const moved = Vector3.Distance(p, before.at[i]!);
				if (carried.has(after.joint[i]!)) most = Math.max(most, moved);
				else expect(moved, `${name} moved ${after.joint[i]}`).toBeLessThan(1e-4);
			});
			expect(most, name).toBeGreaterThan(0.03);
			// Whole: a piece keeps its shape, so no triangle is stretched.
			const index = shell().getIndices()!;
			for (let t = 0; t < index.length; t += 30) {
				const [a, b] = [index[t]!, index[t + 1]!];
				expect(Vector3.Distance(after.at[a]!, after.at[b]!)).toBeCloseTo(
					Vector3.Distance(before.at[a]!, before.at[b]!),
					3
				);
			}
		}
		still();
	});

	it('turns the right side as the left’s mirror', () => {
		const middle = (joint: ScoutJoint) => {
			const { at, joint: held } = corners(shell());
			const { lo, hi } = box(at.filter((_, i) => held[i] === joint));
			return Vector3.Center(lo, hi);
		};
		strike(model, { turns: { 'Arm.L': [0.2, -0.3, 0.1], 'Arm.R': [0.2, -0.3, 0.1] } });
		const [l, r] = [middle('Claw.L'), middle('Claw.R')];
		expect(r.x).toBeCloseTo(-l.x, 2);
		expect(r.y).toBeCloseTo(l.y, 2);
		expect(r.z).toBeCloseTo(l.z, 2);
		still();
	});

	it('reaches ahead with a claw, inside the box it is culled by', () => {
		still();
		const rest = box(corners(shell()).at);
		strike(model, poseAt('reach', 0.5));
		const reach = box(corners(shell()).at);
		expect(reach.hi.z).toBeGreaterThan(rest.hi.z + 0.4);
		const { minimumWorld: lo, maximumWorld: hi } = shell().getBoundingInfo().boundingBox;
		expect(reach.lo.x).toBeGreaterThan(lo.x);
		expect(reach.hi.z).toBeLessThan(hi.z);
		still();
	});

	it('lights each eye by itself, and shares the shell’s paint', () => {
		const other = createScoutModel(scene, file);
		const light = (m: ScoutModel) => (m.eye.material as StandardMaterial).emissiveColor.r;
		model.glow(0);
		other.glow(1);
		expect(light(model)).toBeLessThan(0.3);
		expect(light(other)).toBe(1);
		expect(other.meshes.find((m) => m !== other.eye)!.material).toBe(shell().material);
		other.dispose();
		expect(isCraftCel(shell().material)).toBe(true);
		model.glow(1);
	});
});

describe('its show (#3119)', () => {
	it('is off unless asked for', () => {
		expect(pickScoutShow('')).toBe(false);
		expect(pickScoutShow('?scoutshow=on')).toBe(true);
	});

	it('plays every act, each from how it stands and back to it', () => {
		const round = Object.values(ACTS).reduce((a, b) => a + b, 0);
		const acts = new Set<Act>();
		for (let t = 0; t < round; t += 0.1) acts.add(showing(t).act);
		expect([...acts].sort()).toEqual(Object.keys(ACTS).sort());
		for (const act of Object.keys(ACTS) as Act[])
			for (const k of [0, 1])
				for (const turn of Object.values(poseAt(act, k).turns))
					for (const a of turn) expect(a, `${act} ${k}`).toBeCloseTo(0, 6);
	});

	it('holds one moment, and stands a crowd, for a capture', () => {
		expect(pickScoutAt('')).toBeNull();
		expect(pickScoutAt('?scoutat=reach')).toEqual({ act: 'reach', k: 0.5 });
		expect(pickScoutAt('?scoutat=walk,0.2')).toEqual({ act: 'walk', k: 0.2 });
		expect(pickScoutAt('?scoutat=dance')).toBeNull();
		expect(pickScouts('')).toBe(1);
		expect(pickScouts('?scouts=12')).toBe(12);
		expect(pickScouts('?scouts=999')).toBe(24);
	});
});
