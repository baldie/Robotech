// The ground a Shock Trooper digs through (#3425): a line of mounds pushed up over it, with
// cracks run out from under them and clods thrown off the front, sinking back once it has
// gone by; the swell before it breaks out, spitting dirt; the ring of earth it sits in. The
// land itself never changes shape. One mesh of one lump, drawn once however many: a pool,
// the oldest giving way.
//
// Render only reads: where each is, how deep, and whether it has a ridge is core's
// (core/earth/trooper). What is thrown and how it lies is worked out from the clock and a
// count, so the same moment looks the same.
//
// Taste call (materials, silhouettes): the colours, sizes and times are guesses, not yet
// seen by David.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import { sandAt } from '../../core/earth/land';
import { scoutUp, type Scout } from '../../core/earth/scout';
import { TROOPER } from '../../core/earth/trooper';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { rgb } from './geometry';
import { cityHaze } from './hazePlugin';
import { LAND_COLOURS } from './land';

export const RIDGE = {
	/** Lumps at once. */
	slots: { desktop: 168, lowPower: 80 },
	/** One is pushed up every this far (m). */
	every: { desktop: 0.8, lowPower: 1.2 },
	/** How far out one reaches, and how tall it stands over the grass (m), each give or take a third. */
	wide: 1.05,
	tall: 0.8,
	/** It comes up in, stands for, and sinks back in (ms). */
	riseMs: 110,
	standMs: 2400,
	sinkMs: 2200,
	/** Over it as it goes, this much bigger; and at the end of its swell. */
	head: 1.35,
	swell: 2.7,
	/** Clods: how wide (m), and how fast up they are thrown off a ridge, a swell and a breaking out (m/s). */
	clod: 0.24,
	up: { ridge: 4, swell: 6.5, breaks: 8 },
	/** One off a swell every this long, and so many as it breaks out (ms). */
	spitMs: 45,
	burst: { desktop: 18, lowPower: 9 },
	/** The ring it sits in: how many, and how far out (m). */
	ring: 9,
	ringOut: 1.75
} as const;

const G = 14;
const SIDES = 7;

/** A lump a metre from its middle to its foot and a metre high, uneven, with cracks run out from it over the ground. */
function lump(): VertexData {
	const positions: number[] = [];
	const colors: number[] = [];
	const indices: number[] = [];
	const at = (k: number, out: number, y: number) => {
		const a = (k / SIDES) * 2 * Math.PI;
		const r = out * (0.82 + 0.18 * Math.sin(k * 2.4 + out * 5));
		return [Math.sin(a) * r, y * (0.85 + 0.15 * Math.sin(k * 3.7)), Math.cos(a) * r] as const;
	};
	// Each face has its own corners, so each is one flat tone.
	const face = (tone: number, ...ring: (readonly [number, number, number])[]) => {
		const n = positions.length / 3;
		for (const p of ring) {
			positions.push(...p);
			colors.push(tone, tone, tone, 1);
		}
		indices.push(n, n + 2, n + 1);
		if (ring.length > 3) indices.push(n, n + 3, n + 2);
	};
	for (let k = 0; k < SIDES; k++) {
		const tone = 0.86 + 0.14 * Math.sin(k * 1.9);
		const [a, b] = [k, (k + 1) % SIDES];
		face(tone, at(a, 1, -0.3), at(b, 1, -0.3), at(b, 0.55, 0.68), at(a, 0.55, 0.68));
		face(tone * 1.12, at(a, 0.55, 0.68), at(b, 0.55, 0.68), [0.08, 1, -0.05]);
	}
	for (const [k, long] of [
		[0.4, 2.1],
		[2.6, 1.7],
		[4.9, 2.3]
	] as const) {
		const a = (k / SIDES) * 2 * Math.PI;
		const [s, c] = [Math.sin(a), Math.cos(a)];
		const p = (out: number, side: number) =>
			[s * out + c * side, 0.06, c * out - s * side] as const;
		face(0.3, p(0.7, 0.09), p(0.7, -0.09), p(long, 0));
	}
	const data = new VertexData();
	const normals: number[] = [];
	VertexData.ComputeNormals(positions, indices, normals);
	Object.assign(data, { positions, colors, indices, normals });
	return data;
}

/** One in the pool: standing where it was pushed up, or thrown (`v`). */
interface Lump {
	readonly at: Vec3;
	readonly born: number;
	readonly size: number;
	readonly seed: number;
	readonly v?: Vec3;
	/** How far down from there the ground is (m). */
	readonly fall?: number;
}

interface Over {
	/** Where it last pushed one up, how many it has, and what it was doing. */
	at: Vec3;
	phase: string;
	/** When it last spat. */
	spat: number;
	seen: boolean;
}

export interface RidgeView {
	readonly mesh: Mesh;
	/** The Invid as they are `alpha` of the way through the step. `clock`: the effects' own (ms). */
	frame(invid: readonly Scout[], alpha: number, clock: number): void;
	/** How many lumps are drawn now: a test's. */
	readonly drawn: number;
	dispose(): void;
}

const hash = (n: number) => {
	const v = Math.sin(n * 12.9898) * 43758.5453;
	return v - Math.floor(v);
};
const smooth = (k: number) => {
	const t = Math.min(1, Math.max(0, k));
	return t * t * (3 - 2 * t);
};

export function createRidgeView(
	scene: Scene,
	{ lowPower }: { readonly lowPower: boolean }
): RidgeView {
	const tier = lowPower ? 'lowPower' : 'desktop';
	const slots = RIDGE.slots[tier];
	const mesh = new Mesh('Invid ridge', scene);
	lump().applyToMesh(mesh);
	const paint = cityHaze(new StandardMaterial('Invid ridge', scene));
	paint.diffuseColor = Color3.White();
	paint.specularColor = Color3.Black();
	paint.backFaceCulling = false;
	mesh.material = paint;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	noShadow([mesh], 'vfx');
	const matrices = new Float32Array(slots * 16);
	const colours = new Float32Array(slots * 4).fill(1);
	mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
	mesh.thinInstanceSetBuffer('color', colours, 4, false);
	mesh.thinInstanceCount = 0;
	mesh.setEnabled(false);

	// Fresh from under the grass it is darker than the earth that shows; sand is sand.
	const soil = rgb(LAND_COLOURS.dirt).map((v) => v * 0.72);
	const sand = rgb(LAND_COLOURS.sand).map((v) => v * 0.93);
	const pool: Lump[] = [];
	const over = new Map<number, Over>();
	let count = 0;
	let last = -Infinity;
	let n = 0;
	const place = new Vector3();
	const size = new Vector3();
	const turn = new Quaternion();
	const matrix = new Matrix();

	const add = (l: Omit<Lump, 'seed'>) => {
		pool.push({ ...l, seed: ++count });
		if (pool.length > slots - 3 * 4) pool.shift();
	};
	const throwUp = (from: Vec3, up: number, out: number, clock: number, fall = 1.2) => {
		const [a, b] = [hash(count + 0.3) * 2 * Math.PI, 0.6 + 0.4 * hash(count + 0.7)];
		const v = { x: Math.sin(a) * out * b, y: up * b, z: Math.cos(a) * out * b };
		add({
			at: { x: from.x + Math.sin(a) * 0.4, y: from.y + 0.2, z: from.z + Math.cos(a) * 0.4 },
			born: clock,
			size: RIDGE.clod * (0.6 + 0.9 * hash(count + 0.1)),
			v,
			fall
		});
	};
	const put = (p: Vec3, wide: number, tall: number, yaw: number, tilt = 0) => {
		if (n >= slots) return;
		place.set(p.x, p.y, p.z);
		size.set(wide, tall, wide);
		Quaternion.RotationYawPitchRollToRef(yaw, tilt, 0, turn);
		Matrix.ComposeToRef(size, turn, place, matrix);
		matrix.copyToArray(matrices, n * 16);
		const k = smooth(sandAt(p.x, p.z));
		for (let c = 0; c < 3; c++) colours[n * 4 + c] = soil[c]! + (sand[c]! - soil[c]!) * k;
		n++;
	};

	/** What one is doing to the ground now. */
	const dig = (s: Scout, alpha: number, clock: number) => {
		const { phase, ridge, ms } = s.trooper!;
		const { position: a } = s.before;
		const { position: b } = s;
		const at = {
			x: a.x + (b.x - a.x) * alpha,
			y: a.y + (b.y - a.y) * alpha,
			z: a.z + (b.z - a.z) * alpha
		};
		let o = over.get(s.id);
		if (!o) over.set(s.id, (o = { at, phase, spat: clock, seen: true }));
		o.seen = true;
		if (phase === 'under' && ridge) {
			const gone = Math.hypot(at.x - o.at.x, at.z - o.at.z);
			const every = RIDGE.every[tier];
			// A leap, a new run or up out of the deep: from here on.
			if (gone > 6) o.at = at;
			else
				for (let d = every; d <= gone; d += every) {
					const k = d / gone;
					const p = {
						x: o.at.x + (at.x - o.at.x) * k,
						y: o.at.y + (at.y - o.at.y) * k,
						z: o.at.z + (at.z - o.at.z) * k
					};
					add({ at: p, born: clock, size: 0.8 + 0.5 * hash(count + 0.5) });
					throwUp({ ...p, y: p.y + RIDGE.tall }, RIDGE.up.ridge, 2.2, clock);
					if (d + every > gone) o.at = p;
				}
			put(at, RIDGE.wide * RIDGE.head, RIDGE.tall * RIDGE.head, clock / 90);
		} else if (phase === 'under') o.at = at;
		else if (phase === 'swell') {
			const k = smooth(ms / TROOPER.swellMs);
			const shudder = 1 + 0.07 * Math.sin(clock / 17) * (0.4 + k);
			const big = RIDGE.head + (RIDGE.swell - RIDGE.head) * k;
			put(at, RIDGE.wide * (1 + (big - 1) * 0.75), RIDGE.tall * big * shudder, s.id);
			if (clock - o.spat > RIDGE.spitMs) {
				o.spat = clock;
				throwUp(
					{ ...at, y: at.y + RIDGE.tall * big * 0.85 },
					RIDGE.up.swell * (0.6 + 0.4 * k),
					3,
					clock
				);
			}
		}
		const out = phase === 'climb' || phase === 'up' || phase === 'dig';
		const was = o.phase === 'climb' || o.phase === 'up' || o.phase === 'dig';
		if (out && !was) {
			for (let k = 0; k < RIDGE.burst[tier]; k++) throwUp(at, RIDGE.up.breaks, 5, clock);
			for (let k = 0; k < RIDGE.ring; k++) {
				const a2 = (k / RIDGE.ring) * 2 * Math.PI;
				const r = RIDGE.ringOut * (0.9 + 0.2 * hash(count + k));
				add({
					at: { x: at.x + Math.sin(a2) * r, y: at.y, z: at.z + Math.cos(a2) * r },
					// It stands as long as it is out, and a while after.
					born: clock + 7000,
					size: 0.95 + 0.4 * hash(count + k + 0.5)
				});
			}
		}
		if (phase === 'climb' || phase === 'dig')
			if (clock - o.spat > RIDGE.spitMs * 2) {
				o.spat = clock;
				throwUp(at, RIDGE.up.swell * 0.7, 3, clock);
			}
		o.phase = phase;
	};

	return {
		mesh,
		get drawn() {
			return n;
		},
		frame(invid, alpha, clock) {
			// The clock went back: a new run.
			if (clock < last) {
				pool.length = 0;
				over.clear();
			}
			last = clock;
			n = 0;
			for (const o of over.values()) o.seen = false;
			// One of a wave still up in the sky, or stood on the ground (#3431), is not digging.
			for (const s of invid) if (s.trooper && scoutUp(s) && !s.flight) dig(s, alpha, clock);
			for (const [id, o] of over) if (!o.seen) over.delete(id);
			const { riseMs, standMs, sinkMs, wide, tall } = RIDGE;
			for (let k = pool.length - 1; k >= 0; k--) {
				const l = pool[k]!;
				const age = clock - l.born;
				if (l.v) {
					const t = age / 1000;
					const y = l.at.y + l.v.y * t - (G * t * t) / 2;
					if (y < l.at.y - l.fall!) {
						pool.splice(k, 1);
						continue;
					}
					const p = { x: l.at.x + l.v.x * t, y, z: l.at.z + l.v.z * t };
					put(p, l.size, l.size, l.seed + t * 5, t * 7);
					continue;
				}
				if (age > standMs + sinkMs) {
					pool.splice(k, 1);
					continue;
				}
				// One of a ring is made ahead of its time, and stands till then.
				const rose = age < 0 ? smooth((age + 7000) / riseMs) : smooth(age / riseMs);
				const sunk = smooth((age - standMs) / sinkMs);
				const up = rose * (1 - sunk);
				put(l.at, wide * l.size * (0.75 + 0.25 * up), tall * l.size * up, l.seed * 2.4);
			}
			mesh.thinInstanceCount = n;
			mesh.setEnabled(n > 0);
			if (n) {
				mesh.thinInstanceBufferUpdated('matrix');
				mesh.thinInstanceBufferUpdated('color');
			}
		},
		dispose() {
			mesh.dispose();
			paint.dispose();
		}
	};
}
