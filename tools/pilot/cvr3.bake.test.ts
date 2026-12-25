import { NodeIO, type Document } from '@gltf-transform/core';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { contactPoints, pilotBody, type PilotBodyInput } from '../../src/core/onfoot/pilotRig';
import { add, multiply, rotateVector, type Quat, type Vec3 } from '../../src/core/math';
import { heightOf, OUTPUT, repaint, rigCvr3, SOURCE } from './cvr3';
import { PILOT_JOINTS, type PilotJoint } from './skeleton';

const prim = (doc: Document) => doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
const array = (doc: Document, s: string) => [...prim(doc).getAttribute(s)!.getArray()!];

/** The skin's vertices in a pose (m, the model's frame), each with the joint that holds it most. */
function posed(doc: Document, input: PilotBodyInput): { joint: PilotJoint; at: Vec3 }[] {
	const skin = doc.getRoot().listSkins()[0]!;
	const ibm = skin.getInverseBindMatrices()!.getArray()!;
	const body = pilotBody(input);
	const at: Vec3[] = [];
	const turn: Quat[] = [];
	skin.listJoints().forEach((node, i) => {
		const own = body.joints[node.getName() as PilotJoint] ?? { x: 0, y: 0, z: 0, w: 1 };
		const [x, y, z] = node.getTranslation();
		const parent = skin.listJoints().findIndex((n) => n.listChildren().includes(node));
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
		return { joint: PILOT_JOINTS[J![v * 4]!]!, at: p };
	});
}

const STAND: PilotBodyInput = { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 };

describe('the CVR-3 pilot (#2911)', async () => {
	const made = await rigCvr3(new Uint8Array(readFileSync(SOURCE)));
	const committed = await new NodeIO().read(OUTPUT);

	it('is what tools/pilot/cvr3.ts makes from the Cyclone’s rider: re-run it after changing either', async () => {
		for (const s of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'])
			expect(array(committed, s), s).toEqual(array(made, s));
		const pixels = async (d: Document) =>
			sharp(Buffer.from(d.getRoot().listTextures()[0]!.getImage()!)).raw().toBuffer();
		const [a, b] = await Promise.all([pixels(committed), pixels(made)]);
		expect(a.length).toBe(b.length);
		let diff = 0;
		for (let i = 0; i < a.length; i++) diff += Math.abs(a[i]! - b[i]!);
		expect(diff / a.length).toBeLessThan(0.5);
	});

	it('weights every vertex to at most four joints, summing to one', () => {
		const w = array(made, 'WEIGHTS_0');
		for (let v = 0; v < w.length; v += 4)
			expect(w[v]! + w[v + 1]! + w[v + 2]! + w[v + 3]!).toBeCloseTo(1, 5);
	});

	it('stands as tall as the SDF-1’s pilot, its soles on the floor', () => {
		const ys = posed(made, STAND).map((p) => p.at.y);
		expect(Math.min(...ys)).toBeCloseTo(0, 1);
		expect(Math.max(...ys)).toBeGreaterThan(1.75);
		expect(Math.max(...ys)).toBeLessThan(1.85);
	});

	it('keeps a boot by the floor through every stride, and nothing far under it', () => {
		const gaits = [
			{ gait: 0.25, moving: 1, pace: 1.3 },
			{ gait: 1, moving: 1, pace: 5.2 },
			{ gait: 0.3, moving: 1, crouch: 1 },
			{ gait: 0, moving: 0, crouch: 1 }
		];
		for (const g of gaits)
			for (const stride of [0, 0.5, 1, 1.5]) {
				const input = { ...STAND, ...g, stride };
				const low = Math.min(...posed(made, input).map((p) => p.at.y));
				const rig = Math.min(...contactPoints(pilotBody(input)).map((p) => p.y));
				// Within the armour's thickness of where the rig has the sole or the knee.
				expect(Math.abs(low - rig), JSON.stringify(input)).toBeLessThan(0.07);
			}
	});

	it('takes the maker’s blue off the helmet and the knees, and leaves the rest of his paint', () => {
		const blue = [0.14, 0.6, 0.8] as const;
		const [r, g, b] = repaint('helmet', blue);
		expect(r).toBeGreaterThan(Math.max(g, b) + 0.3);
		const knee = repaint('legs', blue);
		expect(knee[1]).toBeGreaterThan(knee[2]);
		expect(repaint('chest', blue)).toEqual(blue);
		const visor = [0.047, 0.055, 0.075] as const;
		expect(repaint('helmet', visor)).toEqual(visor);
	});

	it('moves heights in order, the head’s own size kept', () => {
		for (let y = 0; y < 1.9; y += 0.05) expect(heightOf(y + 0.05)).toBeGreaterThan(heightOf(y));
		expect(heightOf(1.9) - heightOf(1.7)).toBeCloseTo(0.2, 9);
	});
});
