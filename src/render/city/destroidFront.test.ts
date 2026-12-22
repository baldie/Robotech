// The baked Destroid faces where core aims it (#1282, pass 2). David saw it
// shoot "towards the player": core aimed the volley, but nothing held the
// model's own front to the pose's heading. This reads the committed kit the
// game draws (public/assets/kits/destroid, x mirrored as render/city/kitView
// mirrors it) and checks that its guns point along +z (strikeView
// DESTROID_FORWARD, after kits.ts DESTROID_YAW), that core's MUZZLES sit on
// the real barrel tips, and that a pose turned to an aim, drawn as strikeView
// draws it, points the guns at that aim.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../tools/assets/draco3dgltf.d.ts" />
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { beforeAll, describe, expect, it } from 'vitest';
import { headingTo, MUZZLES, type Mount } from '../../core/beacon/beacon';
import type { Vec3 } from '../../core/math';
import { DESTROID_FORWARD } from './strikeView';

const KIT = resolve(
	fileURLToPath(import.meta.url),
	'../../../../public/assets/kits/destroid/scene.glb'
);

/** Every vertex of the kit's `body`, in the game's frame (x mirrored, as kitView draws it). */
async function bodyPoints(): Promise<Vec3[]> {
	const io = new NodeIO()
		.registerExtensions(ALL_EXTENSIONS)
		.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
	const doc = await io.readBinary(new Uint8Array(await readFile(KIT)));
	const body = doc
		.getRoot()
		.listNodes()
		.find((n) => n.getName() === 'body');
	const out: Vec3[] = [];
	for (const prim of body!.getMesh()!.listPrimitives()) {
		const pos = prim.getAttribute('POSITION')!;
		for (let i = 0; i < pos.getCount(); i++) {
			const [x, y, z] = pos.getElement(i, []) as number[];
			out.push({ x: -x!, y: y!, z: z! });
		}
	}
	return out;
}

const mean = (ps: readonly Vec3[]): Vec3 => ({
	x: ps.reduce((n, p) => n + p.x, 0) / ps.length,
	y: ps.reduce((n, p) => n + p.y, 0) / ps.length,
	z: ps.reduce((n, p) => n + p.z, 0) / ps.length
});
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const DEG = Math.PI / 180;
/** A mount in the model's own frame (facing +z): right is +x. */
const own = (m: Mount): Vec3 => ({ x: m.side, y: m.up, z: m.forward });

describe('the baked Destroid faces where core aims it (#1282)', () => {
	let points: Vec3[] = [];
	beforeAll(async () => {
		points = await bodyPoints();
	});

	it('its guns point along +z: the highest of it, the cannons’ muzzles, is far forward', () => {
		expect(DESTROID_FORWARD).toBe(1);
		const top = Math.max(...points.map((p) => p.y));
		const crown = points.filter((p) => p.y > top - 1.5);
		expect(crown.length).toBeGreaterThan(10);
		expect(mean(crown).z).toBeGreaterThan(10);
	});

	it('core’s MUZZLES are the real barrel tips: on the geometry, at its front end', () => {
		for (const m of [...MUZZLES.cannons, ...MUZZLES.arms]) {
			const p = own(m);
			const near = points.filter((q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 1.5);
			expect(near.length, `${m.side},${m.up},${m.forward}`).toBeGreaterThan(0);
			// Nothing of the barrel round it reaches further forward than its tip.
			const barrel = points.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1.2);
			expect(Math.max(...barrel.map((q) => q.z))).toBeLessThan(p.z + 0.6);
		}
	});

	it('a pose turned to its aim, drawn as strikeView draws it, points its guns at the aim', () => {
		// Its front: from the middle of the body on plan to the middle of its six muzzles.
		const body = mean(points);
		const tips = mean([...MUZZLES.cannons, ...MUZZLES.arms].map(own));
		const front = new Vector3(tips.x - body.x, 0, tips.z - body.z).normalize();
		const post = { x: 400, y: 0, z: -120 };
		for (const aim of [
			{ x: 100, y: 0, z: 60 },
			{ x: 700, y: 0, z: 300 },
			{ x: 380, y: 0, z: -600 },
			{ x: 0, y: 0, z: -130 }
		]) {
			const yaw = headingTo(post, aim);
			// strikeView: Matrix.RotationY(pose.yaw), then the post.
			const drawn = Vector3.TransformNormal(front, Matrix.RotationY(yaw));
			const pointing = Math.atan2(drawn.x, drawn.z);
			expect(turn(pointing, yaw)).toBeLessThan(5 * DEG);
		}
	});
});
