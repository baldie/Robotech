// The Earth town's Flowers of Life (#3227), drawn: each patch's vines on the
// very stalks the pilot and the Cyclone meet (core/earth/flowers), its flowers
// open round a softly lit pod while it is ripe. Pulled, the vines spread and
// the light climbs; torn, it flares pink for as long as the Invid feel it, then
// shuts, dull and dark, and opens again as it grows back.
//
// Render only reads: when each was torn and how far a pull has got are the
// run's. A patch's flowers are written over only when they move: a few times a
// minute as it grows, and each frame of a pull or a flare.
import { Constants } from '@babylonjs/core/Engines/constants';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { FLOWERS, grown, PATCH, type Flowers, type Patch } from '../../core/earth/flowers';
import { HOLDS } from '../../core/hold/hold';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { bloomShape, patchShape, podShape, type BloomState } from './flowerShape';
import { cityHaze } from './hazePlugin';
import type { CityLook } from './looks';
import { faceEye, haloOf } from './softLight';
import { material, type Geometry } from './supplyView';

/** taste:colour-lighting, a guess: how far the light reaches (m) and how strong it is, ripe, all but pulled, and torn. */
export const FLOWER_LIGHT = {
	ripe: [1.15, 0.75],
	pulled: [1.7, 1],
	torn: [3.2, 0.8],
	/** Torn, it beats this often (Hz) by this much, and fails over its last `failsMs`. */
	beatHz: 1.6,
	beat: 0.14,
	failsMs: 1500,
	/** No petal is inked past this (m). */
	inkFade: 16,
	/** Let go of, the vines come back in this long (ms), and so does the light. */
	easeMs: 260
} as const;

/** How a patch looks now, off the run alone. */
export interface PatchLook extends BloomState {
	/** How far its vines are drawn back, 0 to 1. */
	readonly spread: number;
	/** The pod's size, of a ripe one's: none once torn, and then a bud of one. */
	readonly pod: number;
	/** Its light: how far (m) and how strong. */
	readonly light: readonly [number, number];
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const share = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/** Patch `k` at `clock`, `pull` of the way (0 to 1) to being torn. */
export function patchLook(
	flowers: Flowers | undefined,
	k: number,
	clock: number,
	pull: number
): PatchLook {
	const at = flowers?.torn[k] ?? null;
	const g = grown(flowers, k, clock);
	const L = FLOWER_LIGHT;
	if (at === null || g >= 1)
		return {
			open: 1 - 0.3 * pull,
			dull: 0,
			flare: 0.35 * pull,
			spread: pull,
			pod: 1,
			light: [mix(L.ripe[0], L.pulled[0], pull), mix(L.ripe[1], L.pulled[1], pull)]
		};
	const since = clock - at;
	const cry = share(FLOWERS.callMs - since, 0, L.failsMs);
	if (cry > 0) {
		const beat = 1 + L.beat * Math.sin((since / 1000) * 2 * Math.PI * L.beatHz);
		return {
			open: cry,
			dull: 1 - cry,
			flare: cry,
			spread: Math.max(0, 1 - since / 600),
			pod: 0,
			light: [L.torn[0] * beat * cry, L.torn[1] * cry]
		};
	}
	// Shut and dull for a good while, half open late on, and full only as the pod is ready.
	const last = share(g, 0.985, 1);
	return {
		open: Math.max(0.5 * share(g, 0.15, 0.985), last),
		dull: 1 - Math.max(0.55 * share(g, 0.3, 0.985), last),
		flare: 0,
		spread: 0,
		pod: 0.7 * share(g, 0.3, 1) + 0.3 * last,
		light: [L.ripe[0] * last, L.ripe[1] * last]
	};
}

export interface FlowerView {
	readonly meshes: readonly Mesh[];
	/** `pull`: the patch being pulled at, and how long for (ms). */
	frame(
		flowers: Flowers | undefined,
		pull: { readonly patch: number; readonly heldMs: number } | undefined,
		clock: number,
		eye: Vec3
	): void;
	dispose(): void;
}

/** Steps a flower's state is told apart by. */
const FINE = 48;

export function createFlowerView(
	scene: Scene,
	at: readonly Patch[],
	look: CityLook,
	lowPower: boolean
): FlowerView | null {
	if (!at.length) return null;
	const mat = material(scene, look, 'Flowers of Life', undefined, true);
	// Its petals are small: their ink is gone before it is most of what is left of them.
	mat.setVector3('ink', new Vector3(look.ink * 0.8, look.inkWidth * 0.8, FLOWER_LIGHT.inkFade));
	const mesh = (name: string, g: Geometry, updatable = false) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, updatable);
		m.setVerticesData('bary', g.bary, false, 3);
		m.material = mat;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};
	const shell = cityHaze(new StandardMaterial('Pod', scene));
	shell.diffuseColor = new Color3(0.86, 0.36, 0.54);
	shell.emissiveColor = new Color3(0.42, 0.13, 0.25);
	shell.specularColor = Color3.Black();
	const seed = podShape();
	const podData = new VertexData();
	podData.positions = seed.positions;
	podData.indices = seed.indices;
	podData.normals = [];
	VertexData.ComputeNormals(seed.positions, seed.indices, podData.normals);
	const { halo, soft } = haloOf(scene, 'Flowers of Life: light');
	const open: BloomState = { open: 1, dull: 0, flare: 0 };
	const drawn = at.map((p, k) => {
		const { vines, blooms } = patchShape(p, lowPower);
		const stalks = mesh(`Flower of Life ${k}: vines`, vines);
		const flowers = mesh(`Flower of Life ${k}: flowers`, bloomShape(blooms, open), true);
		const pod = new Mesh(`Flower of Life ${k}: pod`, scene);
		podData.applyToMesh(pod);
		pod.material = shell;
		pod.renderingGroupId = WORLD_GROUP;
		pod.isPickable = false;
		// Its light, its own: each fails and beats alone.
		const light = halo.clone(`Flower of Life ${k}: light`);
		light.material = soft.clone(`Flower of Life ${k}: light`);
		light.setEnabled(false);
		for (const m of [stalks, flowers]) m.position.set(p.x, 0, p.z);
		for (const m of [pod, light]) m.position.set(p.x, PATCH.heart, p.z);
		light.rotationQuaternion = new Quaternion();
		return { blooms, stalks, flowers, pod, light, said: '', pulled: 0 };
	});
	// Laid over what is behind it, not added on: added light is lost against the low sun's sky (#3185).
	for (const d of drawn) {
		const m = d.light.material as StandardMaterial;
		m.alphaMode = Constants.ALPHA_COMBINE;
		m.emissiveColor = new Color3(1, 0.36, 0.64);
	}
	halo.dispose();
	const casting = drawn.flatMap((d) => [d.stalks, d.flowers, d.pod]);
	castShadow(scene, casting);
	noShadow(
		drawn.map((d) => d.light),
		'vfx'
	);
	const eyeAt = new Vector3();
	let before: number | null = null;
	return {
		meshes: [...casting, ...drawn.map((d) => d.light)],
		frame(flowers, pull, clock, eye) {
			eyeAt.set(eye.x, eye.y, eye.z);
			mat.setVector3('eye', eyeAt);
			const by = Math.max(0, clock - (before ?? clock)) / FLOWER_LIGHT.easeMs;
			before = clock;
			drawn.forEach((d, k) => {
				const held = pull?.patch === k ? Math.min(1, pull.heldMs / HOLDS.pull) : 0;
				// Up with the hold, and back down over a moment once it is let go.
				d.pulled = held >= d.pulled ? held : Math.max(held, d.pulled - by);
				const now = patchLook(flowers, k, clock, d.pulled);
				const fine = (v: number) => Math.round(v * FINE) / FINE;
				const state = { open: fine(now.open), dull: fine(now.dull), flare: fine(now.flare) };
				const said = `${state.open}:${state.dull}:${state.flare}`;
				if (said !== d.said && (d.said || said !== '1:0:0')) {
					const g = bloomShape(d.blooms, state);
					d.flowers.updateVerticesData(VertexBuffer.PositionKind, g.positions);
					d.flowers.updateVerticesData(VertexBuffer.NormalKind, g.normals);
					d.flowers.updateVerticesData(VertexBuffer.ColorKind, g.colors);
				}
				d.said = said;
				for (const m of [d.stalks, d.flowers]) {
					const wide = 1 + 0.2 * now.spread;
					if (m.scaling.x !== wide) m.scaling.set(wide, 1 - 0.04 * now.spread, wide);
				}
				d.pod.setEnabled(now.pod > 0);
				d.pod.scaling.setAll(now.pod);
				const [reach, strong] = now.light;
				d.light.setEnabled(reach > 0.01);
				if (reach <= 0.01) return;
				d.light.scaling.setAll(reach);
				d.light.material!.alpha = strong;
				faceEye(d.light.position, eye, d.light.rotationQuaternion!);
			});
		},
		dispose() {
			for (const d of drawn) {
				d.light.material?.dispose();
				for (const m of [d.stalks, d.flowers, d.pod, d.light]) m.dispose();
			}
			soft.dispose();
			shell.dispose();
			mat.dispose();
		}
	};
}
