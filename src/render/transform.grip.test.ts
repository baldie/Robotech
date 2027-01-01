/**
 * The New Veritech's gun in its hand (#4386), on the rigs the game loads, the desktop's and the
 * phone's: the right fist round the grip, and no hand, arm or body through the gun, as a Guardian
 * and as a Battloid standing, at ease, walking, kneeling and with both hands on it; and on its way
 * between the Fighter's wing and the Guardian's fist, which is the same way back.
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import type { Gait } from '../core/guardian/guardian';
import { barrelOf } from './craftPose';
import { BATTLOID_MARKS, createTransformView, type TransformView } from './transform';

const STILL: Gait = { left: 0, right: 0, bob: 0 };
const DEG = Math.PI / 180;
type Three = [number, number, number];
type Part = { node: TransformNode; at: Vector3[]; faces: number[] };
type Solid = { at: Three[]; faces: number[] };

/** How deep (the rig's units) `p` is in `solid`: the nearest way out along an axis, or 0 outside it. */
function depth(p: Three, { at, faces }: Solid): number {
	let least = Infinity;
	for (const axis of [0, 1, 2] as const) {
		const u = (axis + 1) % 3;
		const v = (axis + 2) % 3;
		const out = [Infinity, Infinity];
		let over = 0;
		for (let i = 0; i < faces.length; i += 3) {
			const [a, b, c] = [at[faces[i]!]!, at[faces[i + 1]!]!, at[faces[i + 2]!]!];
			const d = (b[v]! - c[v]!) * (a[u]! - c[u]!) + (c[u]! - b[u]!) * (a[v]! - c[v]!);
			if (Math.abs(d) < 1e-12) continue;
			const s = ((b[v]! - c[v]!) * (p[u]! - c[u]!) + (c[u]! - b[u]!) * (p[v]! - c[v]!)) / d;
			const t = ((c[v]! - a[v]!) * (p[u]! - c[u]!) + (a[u]! - c[u]!) * (p[v]! - c[v]!)) / d;
			if (s < 0 || t < 0 || s + t > 1) continue;
			const far = s * a[axis] + t * b[axis] + (1 - s - t) * c[axis] - p[axis];
			if (far > 0) over += Math.sign(d);
			const way = far > 0 ? 0 : 1;
			out[way] = Math.min(out[way]!, Math.abs(far));
		}
		if (over === 0) return 0;
		least = Math.min(least, ...out);
	}
	return least;
}

describe.each(['battloid', 'battloid-lite'])('the gun in the hand (#4386), %s', (v) => {
	const dir = `public/assets/new-veritech/${v}/`;
	const engine = new NullEngine();
	const parts = { gun: [], hand: [], fore: [], left: [], body: [], rest: [] } as Record<
		string,
		Part[]
	>;
	const names: Record<string, RegExp> = {
		gun: /^New:A:gun/,
		hand: /^New:[FB]:handR\./,
		fore: /^New:[FB]:foreR\./,
		left: /^New:[FB]:(handL|foreL)\./,
		body: /^New:[FB]:(torso|head|cap[RL])\./,
		// All else of the hull: the upper arms, the legs, the wings, the Fighter's body.
		rest: /^New:[FB]:/
	};
	let rig: AssetContainer;
	let view: TransformView;

	/** What is drawn of `what` now, in the world. */
	const solid = (what: string, of = parts[what]!): Solid => {
		const out: Solid = { at: [], faces: [] };
		for (const { node, at, faces } of of) {
			if (!node.isEnabled()) continue;
			const from = out.at.length;
			const m = node.getWorldMatrix();
			for (const p of at) {
				const w = Vector3.TransformCoordinates(p, m);
				out.at.push([w.x, w.y, w.z]);
			}
			for (const f of faces) out.faces.push(from + f);
		}
		return out;
	};
	/** The corners and the middles of a solid's faces. */
	const points = ({ at, faces }: Solid): Three[] => {
		const out = [...at];
		for (let i = 0; i < faces.length; i += 3) {
			const c = [0, 1, 2].map((k) => at[faces[i + k]!]!);
			out.push([0, 1, 2].map((k) => (c[0]![k]! + c[1]![k]! + c[2]![k]!) / 3) as Three);
		}
		return out;
	};
	/** How far into each other two solids go. */
	const overlap = (a: Solid, b: Solid) => {
		const into = (from: Solid, to: Solid) => {
			const lo = [0, 1, 2].map((k) => Math.min(...to.at.map((p) => p[k]!)));
			const hi = [0, 1, 2].map((k) => Math.max(...to.at.map((p) => p[k]!)));
			return Math.max(
				0,
				...points(from)
					.filter((p) => p.every((x, k) => x > lo[k]! && x < hi[k]!))
					.map((p) => depth(p, to))
			);
		};
		return Math.max(into(a, b), into(b, a));
	};
	/** The least way between the corners of two solids. */
	const gap = (a: Solid, b: Solid) => {
		let least = Infinity;
		for (const p of a.at)
			for (const q of b.at)
				least = Math.min(least, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2);
		return Math.sqrt(least);
	};
	const pose = (set: () => void) => {
		set();
		for (const n of rig.rootNodes) {
			n.computeWorldMatrix(true);
			for (const c of n.getDescendants(false)) c.computeWorldMatrix(true);
		}
	};

	beforeAll(async () => {
		const io = new NodeIO()
			.registerExtensions(ALL_EXTENSIONS)
			.registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
		const g = JSON.parse(readFileSync(`${dir}scene.gltf`, 'utf8'));
		for (const n of g.nodes) delete n.mesh;
		for (const k of ['meshes', 'materials', 'textures', 'images', 'samplers']) delete g[k];
		g.extensionsRequired = [];
		g.extensionsUsed = [];
		const bin = readFileSync(`${dir}scene.bin`).toString('base64');
		g.buffers[0].uri = `data:application/octet-stream;base64,${bin}`;
		rig = await LoadAssetContainerAsync(`data:${JSON.stringify(g)}`, new Scene(engine), {
			pluginExtension: '.gltf'
		});
		rig.addAllToScene();
		view = createTransformView(rig.animationGroups)!;
		for (const n of (await io.read(`${dir}scene.gltf`)).getRoot().listNodes()) {
			const what = Object.keys(names).find((k) => names[k]!.test(n.getName()));
			if (!what || !n.getMesh()) continue;
			const node = rig.transformNodes.find((t) => t.name === n.getName())!;
			for (const p of n.getMesh()!.listPrimitives()) {
				const pos = p.getAttribute('POSITION')!;
				const at = Array.from({ length: pos.getCount() }, (_, i) =>
					Vector3.FromArray(pos.getElement(i, []))
				);
				parts[what]!.push({ node, at, faces: [...p.getIndices()!.getArray()!] });
			}
		}
	});
	afterAll(() => engine.dispose());

	const aim =
		(right: number, up: number, kick = 0) =>
		() =>
			view.pose(1, STILL, 1, 0, 0, null, 0, 0, {
				amount: 1,
				feet: 0,
				kick,
				dtMs: 5000,
				target: {
					x: -Math.sin(right * DEG) * Math.cos(up * DEG) * 120,
					y: Math.sin(up * DEG) * 120,
					z: -Math.cos(right * DEG) * Math.cos(up * DEG) * 120
				}
			});
	// Level, high, low and to either side, through a round's kick (#4479): one hand's fingertip on it is not a hold.
	it.each([
		[0, 0],
		[0, 55],
		[-40, 0],
		[40, 0],
		[5, -25]
	])('lies in the left palm all through the recoil, aiming %i right and %i up', (right, up) => {
		const bone = rig.transformNodes.find((n) => /GUN_Bone/.test(n.name))!;
		const palm = parts.left!.filter(({ node }) => /handL/.test(node.name));
		for (const kick of [0, 0.5, 1]) {
			pose(aim(right, up, kick));
			const ahead = barrelOf(bone, new Vector3());
			const from = bone.getAbsolutePosition();
			// Along the barrel, and out from its middle.
			const round = (p: Three) => {
				const off = new Vector3(...p).subtractInPlace(from);
				const along = Vector3.Dot(off, ahead);
				return [along, off.subtractInPlace(ahead.scale(along)).length()] as const;
			};
			const shroud = solid('gun')
				.at.map(round)
				.filter(([a]) => a > 1 && a < 2);
			const thick = shroud.map(([, r]) => r).sort((a, b) => a - b)[shroud.length >> 1]!;
			const touching = points(solid('left', palm)).map(round).filter(([, r]) => Math.abs(r - thick) < 0.06); // prettier-ignore
			const at = touching.map(([a]) => a);
			expect(touching.length, `kick ${kick}`).toBeGreaterThan(0);
			expect(Math.max(...at) - Math.min(...at), `touching, kick ${kick}`).toBeGreaterThan(0.6);
		}
	});
	const walk: Gait = { left: 0.3, right: -0.3, bob: 0 };

	it.each<[string, () => void]>([
		['a Guardian', () => view.pose(1, STILL)],
		['a Guardian parked', () => view.pose(1, STILL, 0, 1)],
		['standing up, a quarter', () => view.pose(1, STILL, 0.25)],
		['standing up, half', () => view.pose(1, STILL, 0.5)],
		['standing up, three quarters', () => view.pose(1, STILL, 0.75)],
		['a Battloid in the clip’s pose', () => view.pose(1, STILL, 1)],
		['a Battloid at ease', () => view.pose(1, STILL, 1, 0, 0, null, 1)],
		['a Battloid walking', () => view.pose(1, walk, 1)],
		['a Battloid kneeling', () => view.pose(1, STILL, 1, 0, 1, null, 1)],
		['aiming level', aim(0, 0)],
		['aiming high', aim(0, 55)],
		['aiming far left', aim(-40, 0)],
		['aiming far right', aim(40, 0)],
		['aiming down the street', aim(5, -25)]
	])('has the fist round the grip and nothing through the gun: %s', (name, set) => {
		pose(set);
		const gun = solid('gun');
		const rig = {
			hand: solid('hand'),
			fore: solid('fore'),
			left: solid('left'),
			body: solid('body')
		};
		for (const s of [gun, ...Object.values(rig)]) expect(s.faces.length).toBeGreaterThan(100);
		const deep = Object.fromEntries(
			Object.entries(rig).map(([k, s]) => [k, Number(overlap(gun, s).toFixed(3))])
		);
		// A fist this coarse touches the grip it closes on: a few centimetres, on a craft 14 m long.
		for (const [k, d] of Object.entries(deep)) expect(d, k).toBeLessThan(0.06);
		// And it is held: a fist left open beside it goes through nothing either.
		expect(gap(gun, rig.hand), 'fist on the grip').toBeLessThan(0.05);
		if (name.startsWith('aiming')) expect(gap(gun, rig.left), 'hand under it').toBeLessThan(0.1);
	});

	// Clip seconds: under the wing, off it as the arm comes round, and in the fist.
	it.each([
		['under the wing', 0, 3.3, 0.3],
		['into the hand', 3.35, 3.85, 0.05],
		['carried round', 3.9, 4.85, 0.05]
	] as const)('goes through nothing between Fighter and Guardian: %s', (stage, from, to, step) => {
		const count = Math.round((to - from) / step);
		for (let i = 0; i <= count; i++) {
			const t = from + i * step;
			pose(() => view.pose(t / BATTLOID_MARKS.guardian, STILL));
			const gun = solid('gun');
			for (const k of ['hand', 'fore', 'left', 'body', 'rest']) {
				// The fist is modelled closed, and drawn out as it changes over just then; the gun hangs
				// against the wing.
				const least = k === 'hand' ? 0.13 : k === 'rest' ? 0.12 : 0.06;
				// Piece by piece: each is a closed solid, and most are nowhere near.
				const deep = Math.max(...parts[k]!.map((p) => overlap(gun, solid(k, [p]))));
				expect(deep, `${k} at ${t.toFixed(2)} s`).toBeLessThan(least);
			}
			if (stage === 'carried round')
				expect(gap(gun, solid('hand')), `in the fist at ${t.toFixed(2)} s`).toBeLessThan(0.06);
		}
	});
});
