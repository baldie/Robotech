// The birds on the Earth town's roofs (#3239), drawn: every bird of every flock
// in one mesh, one draw call, a few flat inked faces each. Folded up in a line
// along a roof's edge while their flock sits; wings beating, each a little off
// on its own, while it is up; the last of the way in on open wings.
//
// Render only reads: which perch a flock sits on, or is flying to, and since
// when, is the run's (core/earth/birds), and so is the way it flies. Where each
// bird is in its flock is drawn from its own number, never the clock's or a
// random one. Nothing is written while every flock sits still.
//
// Taste call (silhouettes, pacing): crows, plain and dark so they read against
// the sky. A guess, not yet seen by David.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
import { Vector3 } from '@babylonjs/core/Maths/math';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import { aloft, BIRDS, crownDrop, flightAt, type Flock, type Perch } from '../../core/earth/birds';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { vertexEdited } from './shadowRefresh';
import { rgb } from './geometry';
import type { CityLook } from './looks';
import { geometry, material } from './supplyView';

export const BIRD_LOOK = {
	/** Birds to a flock, and on a weak device. */
	flock: 12,
	flockLow: 6,
	/** One's size, of the shape below, whose wings are 1.1 m across. */
	size: 1.15,
	body: rgb('#3a4052'),
	wing: rgb('#4b5268'),
	beak: rgb('#c9963c'),
	/** Its ink is gone this far off (m): any further, it is most of what is left of one. */
	inkFade: 18,
	/** The last of them is off the roof this long after the first (ms). */
	straggle: 900,
	/** How far one keeps from the flock's middle, along, up and across (m). */
	spread: [5, 1.8, 5],
	/** Wing beats a second, and how far up and down they go (radians). */
	beatHz: 4.6,
	beat: 0.85,
	/** The share of the way at which they leave off beating and glide in. */
	glides: 0.86
} as const;

type P = readonly [number, number, number];

/** A bird's corners: its bill, its head, its body's ring, its tail, then each wing's root, elbow and tip. +z is ahead. */
const enum J {
	Bill,
	Crown,
	CheekL,
	CheekR,
	Back,
	Belly,
	Left,
	Right,
	Rump,
	TailL,
	TailR,
	WingL,
	WingR = WingL + 4
}

/** Its faces, by their corners, counter-clockwise from outside; each wing is two. */
const FACES: readonly (readonly [number, number, number, 'body' | 'wing' | 'beak'])[] = [
	[J.Bill, J.CheekR, J.Crown, 'beak'],
	[J.Bill, J.Crown, J.CheekL, 'beak'],
	[J.Bill, J.CheekL, J.CheekR, 'beak'],
	[J.Crown, J.Right, J.Back, 'body'],
	[J.Crown, J.CheekR, J.Right, 'body'],
	[J.Crown, J.Back, J.Left, 'body'],
	[J.Crown, J.Left, J.CheekL, 'body'],
	[J.CheekR, J.Belly, J.Right, 'body'],
	[J.CheekL, J.Left, J.Belly, 'body'],
	[J.CheekL, J.Belly, J.CheekR, 'body'],
	[J.Rump, J.Back, J.Right, 'body'],
	[J.Rump, J.Left, J.Back, 'body'],
	[J.Rump, J.Right, J.Belly, 'body'],
	[J.Rump, J.Belly, J.Left, 'body'],
	[J.Rump, J.TailR, J.TailL, 'wing'],
	[J.WingR, J.WingR + 2, J.WingR + 1, 'wing'],
	[J.WingR + 1, J.WingR + 2, J.WingR + 3, 'wing'],
	[J.WingL, J.WingL + 1, J.WingL + 2, 'wing'],
	[J.WingL + 1, J.WingL + 3, J.WingL + 2, 'wing']
];

const BODY: readonly P[] = [
	[0, 0.03, 0.31],
	[0, 0.085, 0.2],
	[-0.04, 0.02, 0.21],
	[0.04, 0.02, 0.21],
	[0, 0.075, 0.05],
	[0, -0.075, 0.04],
	[-0.075, 0, 0.04],
	[0.075, 0, 0.04],
	[0, 0.02, -0.18],
	[-0.075, 0.02, -0.34],
	[0.075, 0.02, -0.34]
];

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (v: number) => {
	const k = Math.min(1, Math.max(0, v));
	return k * k * (3 - 2 * k);
};

/**
 * Its corners, in its own frame: `open` 0 with its wings folded along its back
 * to 1 spread, their tips up by `beat` radians (down, below 0).
 */
export function birdShape(open: number, beat: number): P[] {
	const out: P[] = [...BODY];
	const [s, c] = [Math.sin(beat), Math.cos(beat)];
	for (const side of [-1, 1]) {
		/** `x` out along the wing. The outer half beats a little further than the inner. */
		const wing = (x: number, z: number, folded: P): P => [
			side * mix(folded[0], 0.05 + x * c, open),
			mix(folded[1], 0.045 + x * s * (0.7 + 0.6 * x), open),
			mix(folded[2], z, open)
		];
		out.push(
			wing(0, 0.11, [0.05, 0.05, 0.1]),
			wing(0, -0.12, [0.015, 0.07, -0.1]),
			// The elbow leads, so the wing is swept.
			wing(0.27, 0.1, [0.08, 0.01, -0.08]),
			wing(0.5, -0.07, [0.035, 0.03, -0.31])
		);
	}
	return out;
}

/** One bird's own: its place in the line and in the air, how late it is off, and its beat. */
interface Bird {
	/** -1 to 1 along the line, and how far it is turned from looking straight out. */
	readonly along: number;
	readonly turned: number;
	/** Which side of a tree's top it sits on (radians). */
	readonly round: number;
	readonly off: P;
	readonly late: number;
	readonly pace: number;
	readonly phase: number;
}

function birdsOf(flock: number, n: number): Bird[] {
	const rnd = seeded(0x3239 + 101 * flock);
	const range = (a: number, b: number) => a + (b - a) * rnd();
	const [x, y, z] = BIRD_LOOK.spread;
	return Array.from({ length: n }, (_, k) => ({
		along: ((k + range(0.2, 0.8)) / n) * 2 - 1,
		turned: range(-0.7, 0.7) + (rnd() < 0.25 ? Math.PI : 0),
		round: k * 2.4,
		off: [range(-x, x), range(-y, y), range(-z, z)] as const,
		late: rnd(),
		pace: range(0.85, 1.2),
		phase: range(0, 2 * Math.PI)
	}));
}

/** Where a bird's own place is on `p`: in line along a roof, or round the top of a tree. */
function seat(p: Perch, b: Bird): Vec3 {
	if (p.kind === 'tree') {
		const r = p.half * Math.sqrt((b.along + 1) / 2);
		return {
			x: p.x + Math.sin(b.round) * r,
			y: p.y - crownDrop(r),
			z: p.z + Math.cos(b.round) * r
		};
	}
	const s = b.along * p.half;
	return { x: p.x + Math.cos(p.yaw) * s, y: p.y, z: p.z - Math.sin(p.yaw) * s };
}

export interface BirdView {
	readonly mesh: Mesh;
	frame(flocks: readonly Flock[] | undefined, clock: number, eye: Vec3): void;
	/** Where every bird was last drawn, flock by flock. */
	drawn(): readonly Vec3[];
	dispose(): void;
}

export function createBirdView(
	scene: Scene,
	perches: readonly Perch[],
	look: CityLook,
	lowPower: boolean
): BirdView | null {
	const count = Math.min(BIRDS.flocks, perches.length);
	if (!count) return null;
	const L = BIRD_LOOK;
	const n = lowPower ? L.flockLow : L.flock;
	const flocksOf = Array.from({ length: count }, (_, k) => birdsOf(k, n));

	const g = geometry();
	const still = birdShape(0, 0);
	for (let k = 0; k < count * n; k++)
		for (const [a, b, c, what] of FACES) g.tri(still[a]!, still[b]!, still[c]!, L[what]);
	const at = Float32Array.from(g.positions);
	const facing = Float32Array.from(g.normals);
	const mesh = new Mesh('Birds', scene);
	const data = new VertexData();
	data.positions = at;
	data.normals = facing;
	data.colors = g.colors;
	data.indices = Array.from({ length: at.length / 3 }, (_, i) => i);
	data.applyToMesh(mesh, true);
	mesh.setVerticesData('bary', g.bary, false, 3);
	const paint = material(scene, look, 'Birds', undefined, true);
	paint.setVector3('ink', new Vector3(look.ink * 0.8, look.inkWidth * 0.7, L.inkFade));
	mesh.material = paint;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	// They are all over the town: one box round every way they fly, never worked out again.
	mesh.alwaysSelectAsActiveMesh = true;
	const over = (axis: 'x' | 'y' | 'z', side: (...v: number[]) => number) =>
		side(...perches.map((p) => p[axis]));
	const far = 2 * BIRDS.ring + L.spread[0] + 2;
	mesh.doNotSyncBoundingInfo = true;
	mesh.setBoundingInfo(
		new BoundingInfo(
			new Vector3(over('x', Math.min) - far, 0, over('z', Math.min) - far),
			new Vector3(
				over('x', Math.max) + far,
				over('y', Math.max) + BIRDS.lift + 5,
				over('z', Math.max) + far
			)
		)
	);
	mesh.setEnabled(false);
	castShadow(scene, [mesh]);

	const places: Vec3[] = Array.from({ length: count * n }, () => ({ x: 0, y: 0, z: 0 }));
	/** Bird `i`, its corners `shape`, at `p`, facing `yaw` and nose up by `pitch`. */
	const put = (i: number, shape: readonly P[], p: Vec3, yaw: number, pitch: number) => {
		places[i] = p;
		const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
		const world = shape.map(([x, y, z]): P => {
			const up = (y * cp + z * sp) * L.size;
			const on = (z * cp - y * sp) * L.size;
			return [p.x + x * L.size * cy + on * sy, p.y + up, p.z - x * L.size * sy + on * cy];
		});
		FACES.forEach((face, f) => {
			const [a, b, c] = [world[face[0]]!, world[face[1]]!, world[face[2]]!];
			const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
			const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
			const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
			const l = Math.hypot(m[0]!, m[1]!, m[2]!) || 1;
			[a, b, c].forEach((corner, j) => {
				const o = ((i * FACES.length + f) * 3 + j) * 3;
				for (let k = 0; k < 3; k++) {
					at[o + k] = corner[k]!;
					facing[o + k] = m[k]! / l;
				}
			});
		});
	};

	/** On its feet: up off the roof by its own legs, its head up. */
	const sit = (i: number, b: Bird, p: Perch) => {
		const s = seat(p, b);
		put(i, birdShape(0, 0), { ...s, y: s.y + 0.13 }, p.yaw + b.turned, 0.45);
	};
	const fly = (i: number, b: Bird, a: Perch, z: Perch, ms: number, of: number) => {
		const t = (ms - b.late * L.straggle) / (of - L.straggle);
		if (t <= 0) return sit(i, b, a);
		if (t >= 1) return sit(i, b, z);
		const [from, to] = [seat(a, b), seat(z, b)];
		const where = (share: number): Vec3 => {
			// From its own place in the line, out to its own in the flock, and in again.
			const m = flightAt(a, z, share);
			const loose = smooth(share / 0.12) * smooth((1 - share) / 0.15);
			const line = smooth(share);
			const sway = (k: number) => Math.sin(share * 9 * b.pace + b.phase + 2 * k);
			const own = (k: 0 | 1 | 2, axis: 'x' | 'y' | 'z') =>
				m[axis] +
				mix(from[axis] - a[axis], to[axis] - z[axis], line) +
				loose * b.off[k] * (0.8 + 0.4 * sway(k));
			return { x: own(0, 'x'), y: own(1, 'y') + 0.13, z: own(2, 'z') };
		};
		const p = where(t);
		const q = where(Math.min(1, t + 0.004));
		const [dx, dy, dz] = [q.x - p.x, q.y - p.y, q.z - p.z];
		const on = Math.hypot(dx, dz);
		const air = t * (of - L.straggle);
		const open = smooth(air / 160) * smooth(((1 - t) * (of - L.straggle)) / 200);
		// Hard off the roof, steady round, and still for the last of the way.
		const hard = 1 + 0.4 * (1 - smooth(air / 1500));
		const beating = 1 - smooth((t - L.glides) / 0.04);
		const turn = (air / 1000) * L.beatHz * b.pace * 2 * Math.PI + b.phase;
		const beat = mix(0.22, Math.sin(turn) * L.beat * Math.min(1.25, hard), beating);
		const pitch = 0.6 * Math.atan2(dy, on || 1e-6);
		put(i, birdShape(open, beat), p, Math.atan2(dx, dz), pitch);
	};

	const eyeAt = new Vector3();
	/** Which perch each flock was last drawn sitting on; -1 while it is up, or never yet. */
	const sat = Array<number>(count).fill(-1);
	return {
		mesh,
		frame(flocks, clock, eye) {
			mesh.setEnabled(!!flocks?.length);
			if (!flocks?.length) return;
			paint.setVector3('eye', eyeAt.set(eye.x, eye.y, eye.z));
			let moved = false;
			flocks.slice(0, count).forEach((f, k) => {
				const up = aloft(f, perches, clock);
				if (!up && sat[k] === f.at) return;
				sat[k] = up ? -1 : f.at;
				moved = true;
				const here = perches[f.at]!;
				flocksOf[k]!.forEach((b, j) => {
					const i = k * n + j;
					if (up) fly(i, b, perches[f.from!]!, here, up.ms, up.of);
					else sit(i, b, here);
				});
			});
			if (!moved) return;
			mesh.updateVerticesData(VertexBuffer.PositionKind, at);
			mesh.updateVerticesData(VertexBuffer.NormalKind, facing);
			// Only a frame that moved a bird: settled flocks cost the shadow maps nothing (#3526).
			vertexEdited(mesh);
		},
		drawn: () => places,
		dispose() {
			mesh.dispose();
			paint.dispose();
		}
	};
}
