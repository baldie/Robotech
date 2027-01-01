// The Alpha Fighter in its three forms (#4361): its fighter is David's (#3251) to the
// centimetre, each form is canon's size on the ground, and every change between them runs
// either way through the same poses, with a part of each joint always there.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { auditShadows } from '../shadowPolicy';
import { createAlphaChange, SWAPS, type AlphaHold } from './alphaChange';
import { ALPHA_JOINTS, ALPHA_MOUNTS, FIGHTER_PARTS } from './alphaForms';
import {
	ALPHA_PAINTS,
	ALPHA_URL,
	createAlphaModel,
	loadAlpha,
	type AlphaPaint
} from './alphaModel';
import { ACTS, ALPHA_ACTS, alphaPose, changing } from './alphaMoves';
import {
	ALPHA_VERITECH_URL,
	createAlphaVeritechModel,
	loadAlphaVeritech,
	type AlphaVeritechModel
} from './alphaVeritechModel';

const FILE = `public${ALPHA_VERITECH_URL}`;
const open: Scene[] = [];
const newScene = () => {
	const scene = new Scene(new NullEngine());
	open.push(scene);
	return scene;
};
afterAll(() => open.forEach((scene) => scene.getEngine().dispose()));

async function made(paint: AlphaPaint) {
	await loadInBabylon(FILE);
	const scene = newScene();
	const model = createAlphaVeritechModel(scene, await loadAlphaVeritech(scene, paint, FILE), paint);
	return { scene, model, hold: createAlphaChange(model) };
}

/** Every corner as its joints have it now, in the model's own frame, by the joint that holds it; what is shrunk to nothing is left out. */
function posed(model: { root: AlphaVeritechModel['root']; meshes: readonly AbstractMesh[] }) {
	const back = model.root.computeWorldMatrix(true).clone().invert();
	const all = new Map<string, number[]>();
	const at = new Vector3();
	for (const mesh of model.meshes) {
		if (!mesh.isVisible) continue;
		const skeleton = mesh.skeleton!;
		for (const bone of skeleton.bones) {
			const chain = [];
			for (let n = bone.getTransformNode(); n; n = n.parent as typeof n) chain.unshift(n);
			chain.forEach((n) => n.computeWorldMatrix(true));
		}
		skeleton.prepare(true);
		const m = skeleton.getTransformMatrices(mesh);
		const p = mesh.getVerticesData(VertexBuffer.PositionKind)!;
		const by = mesh.getVerticesData(VertexBuffer.MatricesIndicesKind)!;
		const world = mesh.computeWorldMatrix(true).multiply(back);
		for (let i = 0; i < p.length / 3; i++) {
			const o = by[i * 4]! * 16;
			if (Math.hypot(m[o]!, m[o + 1]!, m[o + 2]!) < 1e-6) continue;
			const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
			const v = (a: number) =>
				x * m[o + a]! + y * m[o + 4 + a]! + z * m[o + 8 + a]! + m[o + 12 + a]!;
			Vector3.TransformCoordinatesFromFloatsToRef(v(0), v(1), v(2), world, at);
			const { name } = skeleton.bones[by[i * 4]!]!;
			if (!all.has(name)) all.set(name, []);
			all.get(name)!.push(at.x, at.y, at.z);
		}
	}
	return all;
}
type Posed = ReturnType<typeof posed>;
const box = (all: Posed, only: (joint: string) => boolean = () => true) => {
	const [lo, hi] = [
		[Infinity, Infinity, Infinity],
		[-Infinity, -Infinity, -Infinity]
	];
	for (const [joint, at] of all)
		if (only(joint))
			at.forEach((v, i) => {
				lo[i % 3] = Math.min(lo[i % 3]!, v);
				hi[i % 3] = Math.max(hi[i % 3]!, v);
			});
	return { lo, hi };
};
/** Where each joint is now, in the model's own frame. */
function joints(model: AlphaVeritechModel) {
	posed(model);
	const back = model.root.computeWorldMatrix(true).clone().invert();
	return model.root
		.getChildTransformNodes(false)
		.filter((n) => (ALPHA_JOINTS as readonly string[]).includes(n.name))
		.map((n) => Vector3.TransformCoordinates(n.getAbsolutePosition(), back));
}
const furthest = (a: Vector3[], b: Vector3[]) =>
	Math.max(...a.map((p, i) => Vector3.Distance(p, b[i]!)));

let red: Awaited<ReturnType<typeof made>>;
beforeAll(async () => {
	red = await made('Red');
}, 60_000);

describe('the Alpha Fighter in three forms (#4361)', () => {
	it.each(ALPHA_PAINTS)('%s is one craft in its own paint, and casts its shadow', async (paint) => {
		const { scene, model } = await made(paint);
		const ends = model.meshes.map((m) => m.name.split(' ').at(-1)!).sort();
		expect(ends).toEqual(
			[
				'battloid',
				'engines',
				'fighter',
				'gun',
				`head${paint}`,
				...(paint === 'Red' ? ['visor'] : [])
			].sort()
		);
		const sheet = (end: string) =>
			(model.meshes.find((m) => m.name.endsWith(` ${end}`))!.material as PBRMaterial)
				.albedoTexture!;
		expect(sheet('fighter').name).toContain(`AlphaFighter${paint}`);
		expect(sheet('fighter')).toBe(sheet(`head${paint}`));
		expect(sheet('battloid').name).toContain(`AlphaBattloid${paint}`);
		expect(sheet('gun')).toBe(sheet('battloid'));
		expect(auditShadows(scene)).toEqual([]);
	});

	it('is David’s fighter as a fighter: every corner of his is where he has it', async () => {
		const scene = newScene();
		const file = `public${ALPHA_URL}`;
		await loadInBabylon(file);
		const his = posed(createAlphaModel(scene, await loadAlpha(scene, 'Red', file), 'Red'));
		red.hold(alphaPose('parked', 0.5));
		const ours = posed(red.model);
		const [a, b] = [box(his), box(ours)];
		for (const n of [0, 1, 2]) {
			expect(b.lo[n]).toBeCloseTo(a.lo[n]!, 1);
			expect(b.hi[n]).toBeCloseTo(a.hi[n]!, 1);
		}
		const cell = 0.05;
		const near = new Set<string>();
		for (const at of ours.values())
			for (let i = 0; i < at.length; i += 3)
				near.add([0, 1, 2].map((n) => Math.round(at[i + n]! / cell)).join());
		let [lost, all] = [0, 0];
		for (const at of his.values())
			for (let i = 0; i < at.length; i += 3) {
				const own = [0, 1, 2].map((n) => at[i + n]! / cell);
				let found = false;
				for (const x of [Math.floor(own[0]!), Math.ceil(own[0]!)])
					for (const y of [Math.floor(own[1]!), Math.ceil(own[1]!)])
						for (const z of [Math.floor(own[2]!), Math.ceil(own[2]!)])
							found ||= near.has([x, y, z].join());
				all++;
				if (!found) lost++;
			}
		// A few slivers went where it is cut.
		expect(lost / all).toBeLessThan(0.01);
	});

	it('stands at canon’s height in each form, its feet on the ground', () => {
		for (const [act, high] of [
			['guardian-stand', 5.72],
			['battloid-stand', 8.75]
		] as const) {
			red.hold(alphaPose(act, 0));
			const all = posed(red.model);
			expect(Math.abs(box(all, (j) => /Arm/.test(j)).hi[1]! - high), act).toBeLessThan(0.2);
			for (const foot of ['Toe.L', 'Toe.R', 'Heel.L', 'Heel.R'])
				expect(Math.abs(box(all, (j) => j === `B.${foot}`).lo[1]!), `${act} ${foot}`).toBeLessThan(
					0.03
				);
		}
	});

	it('always shows one part of each joint, and both are one size as they change over', () => {
		for (const [name, at] of Object.entries(SWAPS)) {
			if (name === 'Head') continue;
			for (const joint of FIGHTER_PARTS.filter((j) => j.replace(/\.[LR]$/, '') === name)) {
				/** The box of a half of it, as its joint has it. */
				const own = (form: number, half: 'F' | 'B') => {
					red.hold(changing(form, 1));
					const all = posed(red.model).get(`${half}.${joint}`)!;
					const node = red.model.root.getChildTransformNodes(false).find((n) => n.name === joint)!;
					const into = red.model.root
						.computeWorldMatrix(true)
						.multiply(node.computeWorldMatrix(true).clone().invert());
					const turned: number[] = [];
					for (let i = 0; i < all.length; i += 3) {
						const at = new Vector3(all[i], all[i + 1], all[i + 2]);
						turned.push(...Vector3.TransformCoordinates(at, into).asArray());
					}
					const { lo, hi } = box(new Map([[joint, turned]]));
					return [...lo, ...hi];
				};
				const [before, after] = [own(at - 1e-4, 'F'), own(at + 1e-4, 'B')];
				before.forEach((v, n) =>
					expect(Math.abs(v - after[n]!), `${joint} ${n}`).toBeLessThan(0.02)
				);
			}
		}
		for (let form = 0; form <= 2.0001; form += 0.1) {
			red.hold(changing(form, 1));
			const shown = posed(red.model);
			for (const at of shown.values()) expect(at.every(Number.isFinite)).toBe(true);
			for (const joint of FIGHTER_PARTS) {
				if (joint === 'Head') continue;
				expect(
					shown.has(`F.${joint}`) || shown.has(`B.${joint}`),
					`${joint} at ${form.toFixed(1)}`
				).toBe(true);
			}
		}
	}, 60_000);

	it('moves smoothly the whole way, and is the same pose whichever way it came', () => {
		const at = (form: number, air: number) => {
			red.hold(changing(form, air));
			return joints(red.model);
		};
		let was = at(0, 1);
		for (let n = 1; n <= 200; n++) {
			const now = at(n / 100, 1);
			// The head is out of sight, shrunk to nothing, as it goes from under the nose to the neck.
			const seen = (all: Vector3[]) => all.filter((_, i) => n !== 50 || order[i] !== 'Head');
			expect(furthest(seen(was), seen(now)), `${n}`).toBeLessThan(0.3);
			was = now;
		}
		for (const form of [0.3, 0.5, 1, 1.4, 1.5, 1.8]) {
			const up = at(form, 0);
			at(2, 0);
			expect(furthest(up, at(form, 0))).toBeLessThan(1e-5);
			at(0, 1);
			expect(furthest(up, at(form, 0))).toBeLessThan(1e-5);
		}
	});
	const order: string[] = [];
	beforeAll(() => {
		order.push(
			...red.model.root
				.getChildTransformNodes(false)
				.filter((n) => (ALPHA_JOINTS as readonly string[]).includes(n.name))
				.map((n) => n.name)
		);
	});

	it('keeps its feet on the ground and never in it, in every move', () => {
		for (const act of ALPHA_ACTS) {
			if (!/^(guardian|battloid)-|^(to|from)-battloid/.test(act)) continue;
			for (let k = 0; k <= 1; k += 0.1) {
				const pose = alphaPose(act, k);
				red.hold(pose);
				const low = box(posed(red.model)).lo[1]! + pose.up;
				expect(low, `${act} ${k.toFixed(1)}`).toBeGreaterThan(-0.12);
				if (pose.up === 0) expect(low, `${act} ${k.toFixed(1)}`).toBeLessThan(0.05);
			}
		}
	}, 60_000);

	it('goes from each act into the next with no jump', () => {
		const where = (pose: AlphaHold & { ahead: number; turned: number; up: number }) => {
			red.hold(pose);
			return joints(red.model);
		};
		ALPHA_ACTS.forEach((act, n) => {
			const next = ALPHA_ACTS[(n + 1) % ALPHA_ACTS.length]!;
			const [end, start] = [alphaPose(act, 1), alphaPose(next, 0)];
			const place = (p: typeof end) => [p.ahead, Math.sin(p.turned), Math.cos(p.turned), p.up];
			place(end).forEach((v, i) =>
				expect(v, `${act} into ${next}`).toBeCloseTo(place(start)[i]!, 3)
			);
			expect(furthest(where(end), where(start)), `${act} into ${next}`).toBeLessThan(0.02);
		});
		expect(Math.min(...Object.values(ACTS))).toBeGreaterThan(1);
	});

	it('has its guns and racks on the same panels in every form', () => {
		const { model } = red;
		const within = (leaf: string, joint: string, at: readonly number[]) => {
			const stood = model.stands(joint as 'Body');
			const own = model
				.corners(leaf as 'Gun', ['engines'])
				.map((p) =>
					p.subtract(stood.at).rotateByQuaternionToRef(stood.turned.conjugate(), new Vector3())
				);
			expect(own.length, leaf).toBeGreaterThan(0);
			return Math.min(...own.map((p) => Vector3.Distance(p, new Vector3(...at))));
		};
		for (const { joint, at } of [...ALPHA_MOUNTS.racks, ...ALPHA_MOUNTS.lasers])
			for (const half of joint === 'Nose' ? ['F'] : ['F', 'B'])
				expect(within(`${half}.${joint}`, joint, at), `${half}.${joint}`).toBeLessThan(0.45);
		expect(within('Gun', 'Gun', ALPHA_MOUNTS.gun.at)).toBeLessThan(0.25);
	});
});
