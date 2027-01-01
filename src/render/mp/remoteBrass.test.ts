/**
 * Where another player's gun pod is on this page (#3007), for their brass to
 * come out of: on the rig the copies are made of (public/assets/vermillion/
 * battloid-lite, not LFS), stood where and as their pose has them.
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import { CRAFTS, PLAYER_CRAFT } from '../../core/craft';
import { MUZZLE_REACH } from '../../core/gun/casings';
import type { Pose } from '../../core/net/mp/messages';
import { createRemoteSeats, type RemoteCraft } from './remoteCraft';
import { veritechCopy } from './veritechCopy';

const DIR = 'public/assets/vermillion/battloid-lite/';
/** The rig's nodes and clip, no meshes. */
function rigOnly(): string {
	const g = JSON.parse(readFileSync(`${DIR}scene.gltf`, 'utf8'));
	for (const n of g.nodes) delete n.mesh;
	for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
	g.extensionsRequired = [];
	g.extensionsUsed = [];
	const bin = readFileSync(`${DIR}scene.bin`).toString('base64');
	g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
	return `data:${JSON.stringify(g)}`;
}

const engine = new NullEngine();
const scene = new Scene(engine);
let seats: RemoteCraft;
beforeAll(async () => {
	const container = await LoadAssetContainerAsync(rigOnly(), scene, { pluginExtension: '.gltf' });
	const { alignment } = CRAFTS[PLAYER_CRAFT];
	seats = createRemoteSeats({
		craft: () => veritechCopy(scene, container, alignment),
		pilot: null
	});
});
afterAll(() => engine.dispose());

const draw = (form: 'guardian' | 'battloid', heading: number, x: number) => {
	const pose: Pose = {
		tick: 1,
		body: 'craft',
		form,
		progress: 1,
		stand: form === 'battloid' ? 1 : 0,
		park: 0,
		x,
		y: 8,
		z: 5,
		qx: 0,
		qy: Math.sin(heading / 2),
		qz: 0,
		qw: Math.cos(heading / 2)
	};
	seats.update([{ id: 3, name: 'Max', colour: '#ff0000', pose }]);
	return seats.pod(3);
};

describe("another player's gun pod (#3007)", () => {
	it.each(['guardian', 'battloid'] as const)('%s: at its arm, pointing as it faces', (form) => {
		for (const [heading, x] of [
			[0, 0],
			[Math.PI / 2, 400],
			[-2, -300]
		] as const) {
			const pod = draw(form, heading, x);
			expect(pod?.barrel.x).toBeCloseTo(Math.sin(heading), 3);
			expect(pod?.barrel.z).toBeCloseTo(Math.cos(heading), 3);
			const bone = scene.transformNodes.filter((n) => /GUN_Bone/.test(n.name)).at(-1)!;
			const from = bone.getAbsolutePosition();
			// The barrels run on from the pod's bone, this frame's and not the last's.
			const { muzzle } = pod!;
			const reach = Vector3.Distance(new Vector3(muzzle.x, muzzle.y, muzzle.z), from);
			expect(reach).toBeCloseTo(MUZZLE_REACH, 2);
			expect(pod!.size).toBeCloseTo(1, 5);
			// The New Veritech's gun is bigger, and says so on its bone (#4479).
			bone.scaling.setAll(1.2);
			const big = seats.pod(3)!;
			const far = Vector3.Distance(new Vector3(big.muzzle.x, big.muzzle.y, big.muzzle.z), from);
			expect(far).toBeCloseTo(MUZZLE_REACH * 1.2, 2);
			expect(big.size).toBeCloseTo(1.2, 5);
			bone.scaling.setAll(1);
			expect(Math.hypot(muzzle.x - x, muzzle.z - 5)).toBeLessThan(14);
		}
	});

	it('is none once they are out of sight, or on foot', () => {
		expect(draw('battloid', 0, 0)).not.toBeNull();
		seats.update([]);
		expect(seats.pod(3)).toBeNull();
	});
});
