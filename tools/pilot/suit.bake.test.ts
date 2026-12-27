import { NodeIO, type Document } from '@gltf-transform/core';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { contactPoints, pilotBody, type PilotBodyInput } from '../../src/core/onfoot/pilotRig';
import { add, multiply, rotateVector, type Quat, type Vec3 } from '../../src/core/math';
import { fitPilot, fitRider, PILOT_OUTPUT, RIDER, RIDER_OUTPUT, SUIT } from './suit';
import type { PilotJoint } from './skeleton';

const prim = (doc: Document) => doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
const array = (doc: Document, s: string) => prim(doc).getAttribute(s)!.getArray()!;
const read = (path: string) => new Uint8Array(readFileSync(path));

/** The skin's corners in a pose of the on-foot rig (m, the model's frame). */
function posed(doc: Document, input: PilotBodyInput): Vec3[] {
	const skin = doc.getRoot().listSkins()[0]!;
	const ibm = skin.getInverseBindMatrices()!.getArray()!;
	const body = pilotBody(input);
	const at: Vec3[] = [];
	const turn: Quat[] = [];
	const nodes = skin.listJoints();
	nodes.forEach((node, i) => {
		const own = body.joints[node.getName() as PilotJoint] ?? { x: 0, y: 0, z: 0, w: 1 };
		const [x, y, z] = node.getTranslation();
		const parent = nodes.findIndex((n) => n.listChildren().includes(node));
		at[i] =
			parent < 0
				? add({ x, y, z }, body.lift)
				: add(at[parent]!, rotateVector(turn[parent]!, { x, y, z }));
		turn[i] = parent < 0 ? own : multiply(turn[parent]!, own);
	});
	const [P, J, W] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((s) => array(doc, s));
	return Array.from({ length: P!.length / 3 }, (_, v) => {
		let p: Vec3 = { x: 0, y: 0, z: 0 };
		for (let k = 0; k < 4; k++) {
			const w = W![v * 4 + k]!;
			const j = J![v * 4 + k]!;
			if (!w) continue;
			const [x, y, z] = [P![v * 3]!, P![v * 3 + 1]!, P![v * 3 + 2]!];
			const row = (r: number) =>
				ibm[j * 16 + r]! * x +
				ibm[j * 16 + 4 + r]! * y +
				ibm[j * 16 + 8 + r]! * z +
				ibm[j * 16 + 12 + r]!;
			const q = add(at[j]!, rotateVector(turn[j]!, { x: row(0), y: row(1), z: row(2) }));
			p = add(p, { x: q.x * w, y: q.y * w, z: q.z * w });
		}
		return p;
	});
}

const STAND: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };
const POSES: readonly PilotBodyInput[] = [
	STAND,
	...[
		{ gait: 0.25, moving: 1, pace: 1.3 },
		{ gait: 1, moving: 1, pace: 5.2 },
		{ gait: 0.3, moving: 1, crouch: 1 }
	].flatMap((g) => [0, 0.5, 1, 1.5].map((stride) => ({ ...STAND, ...g, stride }))),
	{ ...STAND, crouch: 1 },
	{ ...STAND, air: 1, vy: 4 },
	{ ...STAND, press: 1 },
	{ ...STAND, aim: { k: 1, pitch: 0, side: 'R' } },
	{ ...STAND, seat: 'driver', astride: 0.8 }
];

describe('the Earth pilot’s body (#3401)', async () => {
	const pilot = await fitPilot(read(SUIT));
	const rider = await fitRider(read(SUIT), read(RIDER));

	it.each([
		['on foot', PILOT_OUTPUT, pilot],
		['on the Cyclone', RIDER_OUTPUT, rider]
	] as const)(
		'%s is what tools/pilot/suit.ts makes of suit.glb: re-run it after changing either',
		async (_, path, made) => {
			const committed = await new NodeIO().read(path);
			for (const s of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'])
				expect(Array.from(array(committed, s)), s).toEqual(Array.from(array(made, s)));
			const pixels = (d: Document) =>
				sharp(Buffer.from(d.getRoot().listTextures()[0]!.getImage()!)).raw().toBuffer();
			const [a, b] = await Promise.all([pixels(committed), pixels(made)]);
			expect(a.equals(b)).toBe(true);
		}
	);

	it.each([
		['on foot', pilot],
		['on the Cyclone', rider]
	] as const)(
		'%s has every corner held by joints that sum to one, its normals of length one',
		(_, doc) => {
			const w = array(doc, 'WEIGHTS_0');
			for (let v = 0; v < w.length; v += 4)
				expect(Math.abs(w[v]! + w[v + 1]! + w[v + 2]! + w[v + 3]! - 1)).toBeLessThan(1e-3);
			const n = array(doc, 'NORMAL');
			for (let v = 0; v < n.length; v += 3)
				expect(Math.abs(Math.hypot(n[v]!, n[v + 1]!, n[v + 2]!) - 1)).toBeLessThan(1e-3);
		}
	);

	it('stands as tall as the SDF-1’s pilot, its soles on the floor', () => {
		const ys = posed(pilot, STAND).map((p) => p.y);
		expect(Math.min(...ys)).toBeCloseTo(0, 1);
		expect(Math.max(...ys)).toBeGreaterThan(1.72);
		expect(Math.max(...ys)).toBeLessThan(1.85);
	});

	it('keeps a boot by the floor through every stride, and nothing far under it', () => {
		for (const input of POSES.filter((p) => !p.air && !p.seat)) {
			const low = Math.min(...posed(pilot, input).map((p) => p.y));
			const rig = Math.min(...contactPoints(pilotBody(input)).map((p) => p.y));
			// Within the armour's thickness of where the rig has the sole or the knee.
			expect(Math.abs(low - rig), JSON.stringify(input)).toBeLessThan(0.09);
		}
	});

	it('pulls no triangle out into a spike in any pose', () => {
		const index = prim(pilot).getIndices()!.getArray()!;
		const bound = posed(pilot, STAND);
		const far = (at: readonly Vec3[], a: number, b: number) =>
			Math.hypot(at[a]!.x - at[b]!.x, at[a]!.y - at[b]!.y, at[a]!.z - at[b]!.z);
		for (const input of POSES) {
			const at = posed(pilot, input);
			let worst = 0;
			for (let i = 0; i < index.length; i += 3)
				for (const [a, b] of [
					[index[i]!, index[i + 1]!],
					[index[i + 1]!, index[i + 2]!],
					[index[i + 2]!, index[i]!]
				] as const)
					worst = Math.max(worst, far(at, a, b) - far(bound, a, b));
			// The undersuit gives most over the shoulder, 0.14 as the arm goes across to the cuff.
			expect(worst, JSON.stringify(input)).toBeLessThan(0.15);
		}
	});
});
