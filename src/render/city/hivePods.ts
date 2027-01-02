// The sleepers in the wall of the hive's chamber (#4502), drawn: each pod's rim and the niche
// behind it, the Shock Trooper asleep in there (./hiveSleeper), and the clear cover that curves
// out over it. From the ticket's words and Canon.md, "Inside a hive": a blue-violet, upright
// oval shell with a clear front and an Invid asleep in it.
//
// Render only reads: which pods are whole, stirring or broken, and since when, is core's
// (core/earth/hivePods), so the shards of a cover are where its age has them.
//
// Three draws: every niche, every sleeper in view, every cover in view and its shards.
// taste:materials, taste:silhouettes: every colour and number is a guess, not yet seen by David.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Matrix, Quaternion, Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Frustum } from '@babylonjs/core/Maths/math.frustum';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { Hive, HiveRun } from '../../core/earth/hive';
import { PODS, type Pod, type PodState } from '../../core/earth/hivePods';
import { podFeet } from '../../core/earth/hivePodStep';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { rgb, scaleRGB, type RGB, type V3 } from './geometry';
import { HAZE_GLSL, HAZE_UNIFORMS, setHaze } from './haze';
import type { Lit } from './hiveChamber';
import { sleeperShape, type Sleeper } from './hiveSleeper';
import type { CityLook } from './looks';
import { loadShockTrooper } from './shockTrooperModel';

export const POD_LOOK = {
	/** The rim, its shaded inner side, and the line where it meets the wall. */
	rim: rgb('#7674e0'),
	throat: rgb('#3a348c'),
	line: rgb('#0c0616'),
	/** The niche: its dark sides, and the light behind what sleeps there. */
	dark: rgb('#0e1238'),
	back: rgb('#4a58d8'),
	/** The cover's own colour, its edge's, and the shine on it. */
	cover: rgb('#5a6af0'),
	edge: rgb('#a8a4ff'),
	shine: rgb('#e0e4ff'),
	/** How thick it looks straight on, and at its edge (0 clear, 1 not). */
	clear: 0.2,
	thick: 0.85,
	/** Sides to a pod, and rings to its cover. */
	round: 28,
	rings: 5,
	/** How long its shards fly (ms). */
	shardMs: 1500,
	/** No sleeper is drawn further off than this (m): any device's, then a weak one's. */
	reach: 110,
	reachLow: 55
} as const;

type Corner = {
	readonly p: V3;
	readonly n: V3;
	readonly c: readonly [number, number, number, number];
};
const TURN = 2 * Math.PI;
/** A pod's outline, side `k` of `round`, `half` [across, up] of it. */
const edge = (k: number, half: readonly [number, number]): [number, number] => {
	const a = ((k + 0.5) / POD_LOOK.round) * TURN;
	const [c, s] = [Math.cos(a), Math.sin(a)];
	const e = 2 / PODS.square;
	return [Math.sign(c) * Math.abs(c) ** e * half[0], Math.sign(s) * Math.abs(s) ** e * half[1]];
};

/** A pod's own axes: across, up the wall, and out of it. */
function frame({ at, yaw, lean }: Pod) {
	const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
	const [sl, cl] = [Math.sin(lean), Math.cos(lean)];
	const u: V3 = [c, 0, -s];
	const v: V3 = [s * sl, cl, c * sl];
	const w: V3 = [s * cl, -sl, c * cl];
	const way = (x: number, y: number, z: number): V3 => [
		u[0] * x + v[0] * y + w[0] * z,
		v[1] * y + w[1] * z,
		u[2] * x + v[2] * y + w[2] * z
	];
	const put = (x: number, y: number, z: number): V3 => {
		const d = way(x, y, z);
		return [at.x + d[0], Math.max(0.01, at.y + d[1]), at.z + d[2]];
	};
	return { way, put };
}

/** Half way along a pod's rim: where the chamber's ribs end under it (./hiveChamber). */
export function podHole(pod: Pod): V3[] {
	const half = [0, 1].map((i) => (PODS.rim[i as 0]! + PODS.mouth[i as 0]!) / 2) as [number, number];
	const { at, yaw, lean } = pod;
	return Array.from({ length: POD_LOOK.round }, (_, k) => {
		const [x, y] = edge(k, half);
		const { way } = frame({ at, yaw, lean });
		const d = way(x, y, 0);
		// Under the floor too: there is no pod without its foot.
		return [at.x + d[0], at.y + d[1], at.z + d[2]];
	});
}

/** Every pod's rim and the niche behind it. */
export function nicheShape(pods: readonly Pod[]): Lit {
	const L = POD_LOOK;
	const g: Lit = { positions: [], normals: [], colors: [] };
	const face = (ring: readonly Corner[]) => {
		for (let i = 1; i + 1 < ring.length; i++)
			for (const q of [ring[0]!, ring[i]!, ring[i + 1]!]) {
				g.positions.push(...q.p);
				g.normals.push(...q.n);
				g.colors.push(...q.c);
			}
	};
	const paint = (c: RGB, light = 0): Corner['c'] => [c[0], c[1], c[2], light];
	pods.forEach((pod) => {
		const { way, put } = frame(pod);
		const n = L.round;
		/** Each ring round it: its reach, how far out of the wall (m), how it looks, and its colour. */
		const rings = [
			{ half: PODS.rim, w: -0.25, lean: 1, out: 0.2, c: paint(L.line) },
			{ half: PODS.rim, w: 0.1, lean: 0.9, out: 0.4, c: paint(scaleRGB(L.rim, 0.45), 0.2) },
			{
				half: [PODS.rim[0] - 0.18, PODS.rim[1] - 0.18],
				w: PODS.lip,
				lean: 0.3,
				out: 1,
				c: paint(L.rim, 0.3)
			},
			{ half: PODS.mouth, w: PODS.lip * 0.75, lean: -0.7, out: 0.7, c: paint(L.throat, 0.3) },
			{
				half: [PODS.mouth[0] * 0.98, PODS.mouth[1] * 0.98],
				w: 0,
				lean: -1,
				out: 0.2,
				c: paint(L.dark, 0.7)
			},
			{
				half: [PODS.mouth[0] * 0.9, PODS.mouth[1] * 0.94],
				w: -PODS.deep,
				lean: -0.8,
				out: 0.6,
				c: paint(scaleRGB(L.back, 0.45), 1)
			}
		] as const;
		const corner = (ring: (typeof rings)[number], k: number): Corner => {
			const [x, y] = edge(k, ring.half as readonly [number, number]);
			const l = Math.hypot(x, y) || 1;
			const m = way((x / l) * ring.lean, (y / l) * ring.lean, ring.out);
			const q = Math.hypot(...m) || 1;
			// Ringed, as the chamber's trunks are.
			const dim = k % 4 === 0 && ring.w > 0.1 ? 0.62 : 1;
			const [r, gr, b, light] = ring.c;
			return {
				p: put(x, y, ring.w),
				n: [m[0] / q, m[1] / q, m[2] / q],
				c: [r * dim, gr * dim, b * dim, light]
			};
		};
		for (let i = 0; i + 1 < rings.length; i++)
			for (let k = 0; k < n; k++)
				face([
					corner(rings[i]!, k),
					corner(rings[i]!, k + 1),
					corner(rings[i + 1]!, k + 1),
					corner(rings[i + 1]!, k)
				]);
		// Lit from behind, brightest behind its head.
		const middle: Corner = { p: put(0, 0.8, -PODS.deep), n: way(0, 0, 1), c: paint(L.back, 1.25) };
		for (let k = 0; k < n; k++)
			face([middle, corner(rings.at(-1)!, k), corner(rings.at(-1)!, k + 1)]);
	});
	return g;
}

/** How far out of the wall the cover is (m), `r` of the way from its middle to its edge. */
export const coverAt = (r: number): number =>
	PODS.lip * 0.7 + (PODS.proud - PODS.lip * 0.7) * Math.sqrt(Math.max(0, 1 - r ** 2.4));

/** A cover, in a pod's own axes, in pieces: each corner's own piece's middle and how that flies (m/s, and a turn). */
function coverShape() {
	const { round, rings } = POD_LOOK;
	const g = {
		position: [] as number[],
		normal: [] as number[],
		mid: [] as number[],
		fly: [] as number[]
	};
	const rnd = seeded(4502);
	const at = (r: number, k: number): V3 => {
		const [x, y] = edge(k, [PODS.mouth[0] + 0.06, PODS.mouth[1] + 0.06]);
		return [x * r, y * r, coverAt(r)];
	};
	const looks = ([x, y, z]: V3): V3 => {
		const deep = Math.max(0.12, (z - PODS.lip * 0.7) / PODS.proud);
		const m = [x / PODS.mouth[0] ** 2, y / PODS.mouth[1] ** 2, deep * 0.9] as const;
		const l = Math.hypot(...m);
		return [m[0] / l, m[1] / l, m[2] / l];
	};
	const piece = (ring: readonly V3[]) => {
		const mid = [0, 1, 2].map((i) => ring.reduce((a, p) => a + p[i]!, 0) / ring.length);
		const fly = [
			mid[0]! * (0.5 + rnd()) + (rnd() - 0.5) * 2,
			mid[1]! * 0.5 + rnd() * 2.4,
			2.5 + 5 * rnd(),
			(rnd() - 0.5) * 16
		];
		for (let i = 1; i + 1 < ring.length; i++)
			for (const p of [ring[0]!, ring[i]!, ring[i + 1]!]) {
				g.position.push(...p);
				g.normal.push(...looks(p));
				g.mid.push(...mid);
				g.fly.push(...fly);
			}
	};
	for (let i = 0; i < rings; i++)
		for (let k = 0; k < round; k++) {
			// Closer together toward its edge, where it turns in.
			const r = (j: number) => Math.sin(((j / rings) * Math.PI) / 2);
			const ring = [at(r(i + 1), k), at(r(i + 1), k + 1), at(r(i), k + 1), at(r(i), k)];
			piece(i ? ring : ring.slice(0, 3));
		}
	return g;
}

const VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec3 mid;
attribute vec4 fly;
// x: how far it has stirred, 0 to 1; y: how cracked it is; z: s since it broke, under 0 for whole; w: its own.
attribute vec4 pod;
#include<instancesDeclaration>
uniform mat4 viewProjection;
uniform float floorAt;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vAt;
varying vec4 vPod;
void main() {
	#include<instancesVertex>
	vec3 p = position;
	vec3 n = normal;
	if (pod.z >= 0.0) {
		float t = pod.z;
		float a = fly.w * t;
		mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a));
		vec3 d = (p - mid) * max(0.0, 1.0 - t * t * 0.44);
		d.yz = turn * d.yz;
		d.xy = turn * d.xy;
		n.yz = turn * n.yz;
		p = mid + d + fly.xyz * t + vec3(0.0, -7.0 * t * t, 0.0);
		p.y = max(p.y, floorAt + 0.05);
	} else {
		// It swells with what stirs in it.
		p.z += pod.x * 0.12 * (1.0 + sin(pod.w * 6.0 + pod.x * 40.0));
	}
	vec4 w = finalWorld * vec4(p, 1.0);
	vPos = w.xyz;
	vNormal = (finalWorld * vec4(n, 0.0)).xyz;
	vAt = position;
	vPod = pod;
	gl_Position = viewProjection * w;
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vAt;
varying vec4 vPod;
uniform vec3 eye;
uniform vec3 cover;
uniform vec3 edge;
uniform vec3 shine;
uniform vec2 clear;
uniform float glow;
${HAZE_GLSL}
vec2 cell(vec2 p) {
	return fract(sin(vec2(dot(p, vec2(12.7, 31.1)), dot(p, vec2(26.9, 18.3)))) * 437.5);
}
// How near (x, y) is to a crack: between the cells of a web.
float crack(vec2 p) {
	vec2 i = floor(p);
	float a = 9.0;
	float b = 9.0;
	for (int x = -1; x <= 1; x++)
		for (int y = -1; y <= 1; y++) {
			vec2 o = i + vec2(float(x), float(y));
			float d = length(o + cell(o) - p);
			if (d < a) { b = a; a = d; } else b = min(b, d);
		}
	return b - a;
}
void main() {
	vec3 n = normalize(vNormal);
	vec3 to = normalize(eye - vPos);
	float facing = abs(dot(n, to));
	float rim = pow(1.0 - facing, 2.2);
	float thick = mix(clear.x, clear.y, rim);
	vec3 color = mix(cover, edge, rim) * glow;
	// The shine on it: an arc near its shoulder, and a short one after it.
	vec2 q = vAt.xy / vec2(${PODS.mouth.map((v) => v.toFixed(2)).join()});
	float around = atan(q.y, q.x);
	float off = abs(length(q) - 0.76);
	float stroke = step(off, 0.045 * sin(clamp((around - 0.55) / 0.75, 0.0, 1.0) * 3.1416));
	stroke = max(stroke, step(off, 0.03 * sin(clamp((around - 0.32) / 0.16, 0.0, 1.0) * 3.1416)));
	float cracks = max(vPod.y, vPod.x);
	float line = cracks > 0.0 ? 1.0 - smoothstep(0.0, 0.03 + 0.07 * cracks, crack(vAt.xy * 1.15 + vPod.w * 7.0)) : 0.0;
	line *= step(length(vAt.xy) * 0.3, cracks * 1.6);
	float lit = vPod.x * (0.5 + 0.5 * sin(vPod.x * 30.0));
	color = mix(color, edge * 1.25, lit * 0.6);
	color = mix(color, shine, clamp(stroke * 0.8 + line, 0.0, 1.0));
	float alpha = clamp(thick + stroke * 0.5 + line * 0.85 + lit * 0.25, 0.0, 0.95);
	if (vPod.z >= 0.0) alpha = mix(0.8, 0.0, smoothstep(1.0, 1.5, vPod.z));
	gl_FragColor = vec4(cityHaze(color, length(vPos - eye)), alpha);
}`;

/** What of a pod's record shows: how far it has stirred and is cracked (0 to 1), and s since it broke, under 0 for whole. Null: nothing of its cover is left. */
export function coverOf(
	state: PodState | undefined,
	now: number
): readonly [stirs: number, cracked: number, broke: number] | null {
	if (!state) return [0, 0, -1];
	if (state.broke !== undefined) {
		const ms = Math.max(0, now - state.broke);
		return ms < POD_LOOK.shardMs ? [0, 1, ms / 1000] : null;
	}
	const stirs =
		state.stirs === undefined ? 0 : Math.min(1, Math.max(0, (now - state.stirs) / PODS.stirMs));
	return [stirs, Math.min(1, state.hits / PODS.hits), -1];
}

/** Whether one still lies in its pod, asleep or dead. */
export const lies = (state: PodState | undefined): boolean => !state?.freed;

export interface HivePodsView {
	readonly meshes: readonly Mesh[];
	/** `seen`: whether the chamber is drawn; `now`: the run's clock (ms); `glow`: how bright its light is, 1 calm. */
	frame(run: HiveRun | undefined, now: number, eye: Vec3, seen: boolean, glow: number): void;
	/** Settles once the sleepers are there to be drawn. */
	readonly ready: Promise<void>;
	dispose(): void;
}

/** `within`: the chamber's own paint, for the niches. `file` is a test's; the game fetches it. */
export function createHivePodsView(
	scene: Scene,
	hive: Hive,
	look: CityLook,
	within: ShaderMaterial,
	lowPower: boolean,
	file: Promise<AssetContainer> = loadShockTrooper(scene)
): HivePodsView {
	const { pods } = hive;
	const L = POD_LOOK;
	const plain = (name: string, material: Mesh['material']) => {
		const m = new Mesh(name, scene);
		m.material = material;
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		m.setEnabled(false);
		return m;
	};
	const niches = plain('Hive pods', within);
	const lit = nicheShape(pods);
	const data = new VertexData();
	data.positions = new Float32Array(lit.positions);
	data.normals = new Float32Array(lit.normals);
	data.colors = new Float32Array(lit.colors);
	data.indices = Uint32Array.from({ length: lit.positions.length / 3 }, (_, i) => i);
	data.applyToMesh(niches, false);

	const glass = new ShaderMaterial(
		'Hive pod cover',
		scene,
		{ vertexSource: VERTEX, fragmentSource: FRAGMENT },
		{
			attributes: ['position', 'normal', 'mid', 'fly', 'pod'],
			uniforms: [
				...['world', 'viewProjection', 'eye', 'cover', 'edge', 'shine', 'clear', 'glow'],
				...['floorAt', ...HAZE_UNIFORMS]
			],
			needAlphaBlending: true
		}
	);
	setHaze(glass, look);
	glass.backFaceCulling = false;
	glass.disableDepthWrite = true;
	glass.setVector3('cover', new Vector3(...L.cover));
	glass.setVector3('edge', new Vector3(...L.edge));
	glass.setVector3('shine', new Vector3(...L.shine));
	glass.setVector2('clear', new Vector2(L.clear, L.thick));
	glass.setFloat('floorAt', -PODS.up);
	const covers = plain('Hive pod covers', glass);
	const shape = coverShape();
	covers.setVerticesData('position', shape.position);
	covers.setVerticesData('normal', shape.normal);
	covers.setVerticesData('mid', shape.mid, false, 3);
	covers.setVerticesData('fly', shape.fly, false, 4);
	covers.setIndices(Array.from({ length: shape.position.length / 3 }, (_, i) => i));

	const many = Math.max(1, pods.length);
	const coverAt = new Float32Array(many * 16);
	const podAt = new Float32Array(many * 4);
	covers.thinInstanceSetBuffer('matrix', coverAt, 16, false);
	covers.thinInstanceSetBuffer('pod', podAt, 4, false);
	covers.alwaysSelectAsActiveMesh = true;
	// Out of sight from the start of a run: their shaders are made as they load all the same.
	const compiled = (m: Mesh) =>
		void m.material
			?.forceCompilationAsync(m, { useInstances: true })
			.catch((error: unknown) => console.error(`${m.name}: no shader`, error));
	compiled(covers);
	const sleepers = plain('Hive sleepers', null);
	const sleeperAt = new Float32Array(many * 16);
	sleepers.alwaysSelectAsActiveMesh = true;
	noShadow([niches, sleepers], 'interior-only');
	noShadow([covers], 'glass');

	// Where each pod's cover hangs, and where who is in it stands: asleep, and fallen in on itself.
	const [turn, place] = [new Quaternion(), new Vector3()];
	const matrix = (x: number, y: number, z: number, yaw: number, pitch: number): Matrix => {
		Quaternion.RotationYawPitchRollToRef(yaw, pitch, 0, turn);
		return Matrix.Compose(Vector3.One(), turn, place.set(x, y, z));
	};
	const hung = pods.map(({ at, yaw, lean }) => matrix(at.x, at.y, at.z, yaw, lean));
	const stood = pods.map((pod) => {
		const { x, y, z } = podFeet(pod);
		return [matrix(x, y, z, pod.yaw, 0), matrix(x, y - 0.3, z, pod.yaw, 0.1)] as const;
	});

	let disposed = false;
	let from: AssetContainer | null = null;
	let body: Sleeper | null = null;
	const ready = file.then(
		(it) => {
			if (disposed) return it.dispose();
			from = it;
			body = sleeperShape(scene, it, PODS.sunk - PODS.deep);
			const d = new VertexData();
			d.positions = new Float32Array(body.positions);
			d.normals = new Float32Array(body.normals);
			d.uvs = new Float32Array(body.uvs);
			d.colors = new Float32Array(body.colors);
			d.indices = Uint32Array.from({ length: body.positions.length / 3 }, (_, i) => i);
			d.applyToMesh(sleepers, false);
			sleepers.material = body.paint;
			sleepers.thinInstanceSetBuffer('matrix', sleeperAt, 16, false);
			compiled(sleepers);
		},
		(error: unknown) => console.error('The hive’s sleepers could not load', error)
	);

	const reach = lowPower ? L.reachLow : L.reach;
	const eyeAt = new Vector3();
	const on = (m: Mesh, yes: boolean) => {
		if (m.isEnabled(false) !== yes) m.setEnabled(yes);
	};
	return {
		meshes: [niches, sleepers, covers],
		ready,
		frame(run, now, eye, seen, glow) {
			on(niches, seen);
			if (!seen) {
				on(sleepers, false);
				on(covers, false);
				return;
			}
			eyeAt.set(eye.x, eye.y, eye.z);
			glass.setVector3('eye', eyeAt);
			glass.setFloat('glow', glow);
			const camera = scene.activeCamera;
			const planes =
				camera && Frustum.GetPlanes(camera.getViewMatrix().multiply(camera.getProjectionMatrix()));
			const shown = pods
				.map(({ at }, k) => ({
					k,
					off: Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z),
					in:
						!planes ||
						planes.every(
							(p) => p.normal.x * at.x + p.normal.y * at.y + p.normal.z * at.z + p.d > -7
						)
				}))
				.filter((p) => p.in)
				// The furthest first: a cover is seen through the next.
				.sort((a, b) => b.off - a.off);
			let [c, s] = [0, 0];
			for (const { k, off } of shown) {
				const state = run?.pods?.[k];
				const over = coverOf(state, now);
				if (over) {
					hung[k]!.copyToArray(coverAt, c * 16);
					podAt.set([...over, (k * 0.618) % 1], c * 4);
					c++;
				}
				if (body && off < reach && lies(state)) {
					stood[k]![state?.broke === undefined ? 0 : 1].copyToArray(sleeperAt, s * 16);
					s++;
				}
			}
			on(covers, c > 0);
			if (c) {
				covers.thinInstanceCount = c;
				covers.thinInstanceBufferUpdated('matrix');
				covers.thinInstanceBufferUpdated('pod');
			}
			on(sleepers, s > 0);
			if (s) {
				sleepers.thinInstanceCount = s;
				sleepers.thinInstanceBufferUpdated('matrix');
			}
		},
		dispose() {
			disposed = true;
			for (const m of [niches, sleepers, covers]) m.dispose();
			glass.dispose();
			body?.dispose();
			from?.dispose();
		}
	};
}
