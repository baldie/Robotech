/**
 * The committed hero posed as the game parks it, for the tests that hold
 * core's numbers of the parked Veritech to the model (#523, #4084).
 */
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { belowKnee, legOf } from '../../src/render/transform';
import { BATTLOID_CLIP, STANCE } from '../../src/render/transformMarks';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

export type V = [number, number, number];
type Q = [number, number, number, number];
const mul = (a: Q, b: Q): Q => [
	a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
	a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
	a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
	a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
const turn = (q: Q, v: V): V => {
	const p = mul(mul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
	return [p[0], p[1], p[2]];
};
/** A turn of `a` radians about glTF x, the wing axis. */
const aboutX = (a: number): Q => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];

/**
 * Poses the clip at the key nearest `seconds`, then, with `stance`, the parked
 * Guardian's legs as render/transform `pose` does (#398): the shin about the
 * knee, then the leg about the hip, on the flat pivots.
 */
export function pose(doc: Document, seconds: number, stance: boolean) {
	const clip = doc
		.getRoot()
		.listAnimations()
		.find((a) => a.getName() === BATTLOID_CLIP)!;
	const nodes = new Set<Node>();
	for (const channel of clip.listChannels()) {
		const sampler = channel.getSampler()!;
		const size = channel.getTargetPath() === 'rotation' ? 4 : 3;
		const input = sampler.getInput()!.getArray()!;
		let k = 0;
		for (let i = 0; i < input.length; i++)
			if (Math.abs(input[i]! - seconds) < Math.abs(input[k]! - seconds)) k = i;
		const v = Array.from(
			sampler
				.getOutput()!
				.getArray()!
				.slice(k * size, k * size + size)
		);
		const node = channel.getTargetNode()!;
		nodes.add(node);
		if (size === 4) node.setRotation(v as Q);
		else if (channel.getTargetPath() === 'translation') node.setTranslation(v as V);
	}
	if (!stance) return;
	const find = (re: RegExp) => [...nodes].find((n) => re.test(n.getName()))!;
	const hip = {
		R: find(/LEG\.UPPER\.R_/).getTranslation() as V,
		L: find(/LEG\.UPPER\.L_/).getTranslation() as V
	};
	const knee = {
		R: find(/LEG\.LOWER\.R_/).getTranslation() as V,
		L: find(/LEG\.LOWERx?\.L_/).getTranslation() as V
	};
	const hipTurn = aboutX(-STANCE.hip);
	const kneeTurn = aboutX(-STANCE.knee);
	for (const node of nodes) {
		const leg = legOf(node.getName());
		if (!leg) continue;
		let p = node.getTranslation() as V;
		let q = node.getRotation() as Q;
		if (belowKnee(node.getName())) {
			const k = knee[leg];
			const o = turn(kneeTurn, [p[0] - k[0], p[1] - k[1], p[2] - k[2]]);
			p = [k[0] + o[0], k[1] + o[1], k[2] + o[2]];
			q = mul(kneeTurn, q);
		}
		const h = hip[leg];
		const o = turn(hipTurn, [p[0] - h[0], p[1] - h[1], p[2] - h[2]]);
		node.setTranslation([h[0] + o[0], h[1] + o[1], h[2] + o[2]]);
		node.setRotation(mul(hipTurn, q));
	}
}

/**
 * Every vertex in the machine's own frame as onfoot/shape measures it: x to
 * its right, y up from the soles `foot` under the pivot, z toward the nose
 * (the nose is glTF -z). `of`: only the nodes it says.
 */
export function vertices(
	doc: Document,
	foot: number,
	of: (node: Node) => boolean = () => true
): V[] {
	const out: V[] = [];
	const e = [0, 0, 0];
	for (const node of doc.getRoot().listNodes()) {
		const mesh = node.getMesh();
		if (!mesh || !of(node)) continue;
		const m = node.getWorldMatrix();
		for (const prim of mesh.listPrimitives()) {
			const position = prim.getAttribute('POSITION')!;
			for (let i = 0; i < position.getCount(); i++) {
				position.getElement(i, e);
				const [x, y, z] = [e[0]!, e[1]!, e[2]!];
				out.push([
					m[0] * x + m[4] * y + m[8] * z + m[12],
					m[1] * x + m[5] * y + m[9] * z + m[13] + foot,
					-(m[2] * x + m[6] * y + m[10] * z + m[14])
				]);
			}
		}
	}
	return out;
}

/** The hero every form is posed from, fresh each time; `new-veritech` (#4282) has the same pivots and clip. */
export async function readBattloid(
	model: 'vermillion' | 'new-veritech' = 'vermillion'
): Promise<Document> {
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
	return io.read(join(REPO_ROOT, 'public/assets', model, 'battloid/scene.gltf'));
}
