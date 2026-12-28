// The Earth town's Flowers of Life (#3227), drawn: each patch's vines on the
// very stalks the pilot and the Cyclone meet (core/earth/flowers), and its
// flowers open round a softly lit pod while it is ripe. Pulled at, the vines
// draw back and the light climbs. Torn, it flares pink for as long as the Invid
// feel it, then shuts, dull and dark, and opens again as it grows back. Any warm
// body near by, it leans to (#3228, ./flowerLean), a little golden dust over it.
//
// Render only reads: when each was torn, and how long one has been pulled at,
// are the run's. A patch's flowers are written over only when they have moved:
// every frame of a pull, a flare or a turn, and a few times a minute as it grows.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { FLOWERS, grown, PATCH, tornFor, type Flowers, type Patch } from '../../core/earth/flowers';
import { HOLDS } from '../../core/hold/hold';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { createDust, dustPaint } from './flowerDust';
import { LEAN, leant, leanTo, UPRIGHT } from './flowerLean';
import { bloomShape, patchShape, podShape, type BloomState } from './flowerShape';
import { cityHaze } from './hazePlugin';
import type { CityLook } from './looks';
import { faceEye, softLight } from './softLight';
import { material, type Geometry } from './supplyView';

/** taste:colour-lighting, a guess: how far the light reaches (m) and how strong it is, ripe, as the pod comes away, and torn. */
export const FLOWER_LIGHT = {
	ripe: [1.15, 0.75],
	pulled: [1.7, 1],
	torn: [3.2, 0.8],
	/** Torn, it beats this often (Hz), by this much, and fails over its last `failsMs`. */
	beatHz: 1.6,
	beat: 0.14,
	failsMs: 1500,
	/** Its petals' ink is gone this far off (m): any further, it is most of what is left of them. */
	inkFade: 16,
	/** Let go of, the vines and the light are back as they were in this long (ms); torn, the vines in `springMs`. */
	easeMs: 260,
	springMs: 600
} as const;

/** How far back it has grown (0 to 1) when its flowers start to open, when their pink comes back, and when it is all but ripe. */
const GROWING = { opens: FLOWERS.shelters, pinks: 0.3, ripens: 0.985 } as const;

/** How a patch looks now, off the run alone. */
export interface PatchLook extends BloomState {
	/** How far its vines are drawn back, 0 to 1. */
	readonly spread: number;
	/** The pod's size, of a ripe one's. */
	readonly pod: number;
	/** Its light: how far (m), and how strong. */
	readonly light: readonly [number, number];
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** How far `v` is from `a` to `b`, 0 to 1. */
const share = (v: number, a: number, b: number) => Math.min(1, Math.max(0, (v - a) / (b - a)));

/** Patch `k` at `clock`, pulled at `pull` of the way (0 to 1) to tearing. */
export function patchLook(
	flowers: Flowers | undefined,
	k: number,
	clock: number,
	pull: number
): PatchLook {
	const L = FLOWER_LIGHT;
	const back = grown(flowers, k, clock);
	const ms = tornFor(flowers, k, clock) ?? Infinity;
	if (back >= 1)
		return {
			open: 1 - 0.3 * pull,
			dull: 0,
			flare: 0.35 * pull,
			spread: pull,
			pod: 1,
			light: [mix(L.ripe[0], L.pulled[0], pull), mix(L.ripe[1], L.pulled[1], pull)]
		};
	if (ms < FLOWERS.callMs) {
		const cry = share(FLOWERS.callMs - ms, 0, L.failsMs);
		const beat = 1 + L.beat * Math.sin((ms / 1000) * L.beatHz * 2 * Math.PI);
		return {
			open: cry,
			dull: 1 - cry,
			flare: cry,
			spread: 1 - share(ms, 0, L.springMs),
			pod: 0,
			light: [L.torn[0] * beat * cry, L.torn[1] * cry]
		};
	}
	// Half open for most of it, and all the way, and lit, only as the pod is ready.
	const { opens, pinks, ripens } = GROWING;
	const last = share(back, ripens, 1);
	const pink = share(back, pinks, ripens);
	return {
		open: Math.max(0.5 * share(back, opens, ripens), last),
		dull: 1 - Math.max(0.55 * pink, last),
		flare: 0,
		spread: 0,
		pod: mix(0.7 * pink, 1, last),
		light: [L.ripe[0] * last, L.ripe[1] * last]
	};
}

export interface FlowerView {
	readonly meshes: readonly Mesh[];
	/** `pull`: the patch being pulled at, and how long for (ms). `warm`: where every pilot and Invid is. */
	frame(
		flowers: Flowers | undefined,
		pull: { readonly patch: number; readonly heldMs: number } | undefined,
		clock: number,
		eye: Vec3,
		warm?: readonly Vec3[]
	): void;
	/** The nearest patch to the last eye whose flowers are turning now (#3228), and how fast, 0 to 1; null for none. */
	turning(): { readonly at: Vec3; readonly share: number } | null;
	dispose(): void;
}

/** A flower's state is told apart in this many steps. */
const STEPS = 48;
const stepped = (v: number) => Math.round(v * STEPS) / STEPS;
const OPEN: BloomState = { open: 1, dull: 0, flare: 0 };

export function createFlowerView(
	scene: Scene,
	at: readonly Patch[],
	look: CityLook,
	lowPower: boolean
): FlowerView | null {
	if (!at.length) return null;
	const paint = material(scene, look, 'Flowers of Life', undefined, true);
	paint.setVector3('ink', new Vector3(look.ink * 0.8, look.inkWidth * 0.8, FLOWER_LIGHT.inkFade));
	const shell = cityHaze(new StandardMaterial('Pod', scene));
	shell.diffuseColor = new Color3(0.86, 0.36, 0.54);
	shell.emissiveColor = new Color3(0.42, 0.13, 0.25);
	shell.specularColor = Color3.Black();

	const spores = dustPaint(scene);

	const placed = (m: Mesh, p: Patch, y: number) => {
		m.position.set(p.x, y, p.z);
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		return m;
	};
	const painted = (name: string, g: Geometry, updatable: boolean) => {
		const m = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = g.positions;
		data.normals = g.normals;
		data.colors = g.colors;
		data.indices = Array.from({ length: g.positions.length / 3 }, (_, i) => i);
		data.applyToMesh(m, updatable);
		m.setVerticesData('bary', g.bary, false, 3);
		m.material = paint;
		return m;
	};
	const seed = new VertexData();
	Object.assign(seed, podShape());
	const drawn = at.map((p, k) => {
		const name = (part: string) => `Flower of Life ${k}: ${part}`;
		const { vines, blooms } = patchShape(p, lowPower);
		const pod = new Mesh(name('pod'), scene);
		seed.applyToMesh(pod);
		pod.material = shell;
		// Each has a light of its own: it beats and fails alone.
		const light = placed(softLight(scene, name('light'), true), p, PATCH.heart);
		light.rotationQuaternion = new Quaternion();
		return {
			blooms,
			vines: placed(painted(name('vines'), vines, false), p, 0),
			flowers: placed(painted(name('flowers'), bloomShape(blooms, OPEN), true), p, 0),
			pod: placed(pod, p, PATCH.heart),
			light,
			dust: createDust(scene, name('dust'), spores, p, lowPower),
			/** How it leans now, and as its flowers were last written. */
			lean: UPRIGHT,
			written: UPRIGHT,
			/** The state its flowers were last written in, and how far it was last drawn pulled at. */
			state: OPEN,
			pulled: 0
		};
	});
	const lights = drawn.flatMap((d) => [d.light, d.dust.mesh]);
	const solid = drawn.flatMap((d) => [d.vines, d.flowers, d.pod]);
	castShadow(scene, solid);
	noShadow(lights, 'vfx');

	const eyeAt = new Vector3();
	const over = new Matrix();
	let last: number | null = null;
	let turning: ReturnType<FlowerView['turning']> = null;
	return {
		meshes: [...solid, ...lights],
		frame(flowers, pull, clock, eye, warm = []) {
			eyeAt.set(eye.x, eye.y, eye.z);
			paint.setVector3('eye', eyeAt);
			const ms = Math.max(0, clock - (last ?? clock));
			const eased = ms / FLOWER_LIGHT.easeMs;
			last = clock;
			turning = null;
			let nearest = Infinity;
			drawn.forEach((d, k) => {
				// Up with the hold, and back over a moment once it is let go.
				const held = pull?.patch === k ? Math.min(1, pull.heldMs / HOLDS.pull) : 0;
				d.pulled = Math.max(held, d.pulled - eased);
				const now = patchLook(flowers, k, clock, d.pulled);
				const p = at[k]!;

				const to = leanTo(p, warm);
				const left = Math.hypot(to.x - d.lean.x, to.z - d.lean.z);
				d.lean = leant(d.lean, to, ms);
				const far = Math.hypot(p.x - eye.x, p.z - eye.z);
				if (ms > 0 && left > 0.03 && far < nearest) {
					nearest = far;
					turning = { at: { x: p.x, y: PATCH.heart, z: p.z }, share: Math.min(1, left) };
				}
				const lean = { x: stepped(d.lean.x), z: stepped(d.lean.z) };
				const leans = lean.x !== d.written.x || lean.z !== d.written.z;
				if (leans) d.written = lean;
				d.dust.frame(now.pod >= 1, clock, eye);

				const state = {
					open: stepped(now.open),
					dull: stepped(now.dull),
					flare: stepped(now.flare)
				};
				const { open, dull, flare } = d.state;
				if (leans || state.open !== open || state.dull !== dull || state.flare !== flare) {
					const g = bloomShape(d.blooms, state, lean);
					d.flowers.updateVerticesData(VertexBuffer.PositionKind, g.positions);
					d.flowers.updateVerticesData(VertexBuffer.NormalKind, g.normals);
					d.flowers.updateVerticesData(VertexBuffer.ColorKind, g.colors);
					d.state = state;
				}
				const wide = 1 + 0.2 * now.spread;
				for (const m of [d.vines, d.flowers])
					if (m.scaling.x !== wide) m.scaling.set(wide, 1 - 0.04 * now.spread, wide);

				// Its stalks lean over with them, the more the higher up; the pod goes with its stem.
				if (leans) {
					const [x, z] = [LEAN.tilt * lean.x, LEAN.tilt * lean.z];
					Matrix.FromValuesToRef(1, 0, 0, 0, x, 1, z, 0, 0, 0, 1, 0, 0, 0, 0, 1, over);
					for (const m of [d.vines, d.flowers]) m.setPreTransformMatrix(over);
					for (const m of [d.pod, d.light])
						m.position.set(p.x + x * PATCH.heart, PATCH.heart, p.z + z * PATCH.heart);
				}

				d.pod.setEnabled(now.pod > 0);
				d.pod.scaling.setAll(now.pod);
				const [reach, strong] = now.light;
				const lit = reach > 0.01;
				d.light.setEnabled(lit);
				if (!lit) return;
				d.light.scaling.setAll(reach);
				d.light.material!.alpha = strong;
				faceEye(d.light.position, eye, d.light.rotationQuaternion!);
			});
		},
		turning: () => turning,
		dispose() {
			for (const m of solid) m.dispose();
			for (const d of drawn) {
				d.light.dispose(false, true);
				d.dust.mesh.dispose();
			}
			spores.dispose();
			paint.dispose();
			shell.dispose();
		}
	};
}
