// The green Queadluun-Rau's body and limbs follow its thrust (#2045).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { length, sub, type Quat, type Vec3 } from '../math';
import { FOE_MUZZLES, rauMuzzles } from './muzzles';
import {
	FOOT,
	FOREARM,
	pickRauRig,
	RAU_MOTION,
	RAU_PARTS,
	RAU_RIG,
	rauAttitude,
	rauJoints,
	rauLook,
	rauPartOf,
	rauParts,
	SHANK,
	SIDE_START,
	stepRauPose,
	THIGH,
	UPPER_ARM,
	type RauPose
} from './rauRig';

const STEP = 1000 / 60;
const LEVEL: Quat = { x: 0, y: 0, z: 0, w: 1 };

/**
 * The scan as Babylon loads it (the model's frame): every vertex of
 * `public/assets/meltrandi/slice`, through the glTF's own nodes (their
 * rotations cancel; AssetRoot scales and moves it) and the loader's x mirror.
 */
function scan(): Float32Array {
	const dir = 'public/assets/meltrandi/slice/';
	const gltf = JSON.parse(readFileSync(`${dir}scene.gltf`, 'utf8')) as {
		nodes: { name?: string; scale?: number[]; translation?: number[] }[];
		meshes: { primitives: { attributes: { POSITION: number } }[] }[];
		accessors: { count: number; bufferView: number; byteOffset?: number }[];
		bufferViews: { byteOffset?: number; byteStride?: number }[];
	};
	const bin = readFileSync(`${dir}scene.bin`);
	const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
	const root = gltf.nodes.find((n) => n.name === 'AssetRoot')!;
	const s = root.scale![0]!;
	const t = root.translation!;
	const out: number[] = [];
	for (const mesh of gltf.meshes) {
		const a = gltf.accessors[mesh.primitives[0]!.attributes.POSITION]!;
		const view = gltf.bufferViews[a.bufferView]!;
		const stride = view.byteStride ?? 12;
		const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
		for (let i = 0; i < a.count; i++) {
			const at = base + i * stride;
			const x = data.getFloat32(at, true) * s + t[0]!;
			const y = data.getFloat32(at + 4, true) * s + t[1]!;
			const z = data.getFloat32(at + 8, true) * s + t[2]!;
			out.push(-x, y, z);
		}
	}
	return Float32Array.from(out);
}

/** Steps a pose through `velocities` (m/s, one a step), facing +z. */
function fly(velocities: readonly Vec3[], start: RauPose | null = null, salt = 7): RauPose {
	let pose = start;
	let at: Vec3 = { x: 0, y: 30, z: 0 };
	for (const v of velocities) {
		const next = {
			x: at.x + (v.x * STEP) / 1000,
			y: at.y + (v.y * STEP) / 1000,
			z: at.z + (v.z * STEP) / 1000
		};
		pose = stepRauPose(
			pose,
			{ position: next, before: at, orientation: LEVEL, firing: false },
			STEP,
			RAU_MOTION,
			salt
		);
		at = next;
	}
	return pose!;
}

const steady = (v: Vec3, n: number) => Array.from({ length: n }, () => v);
const ramp = (from: Vec3, to: Vec3, n: number) =>
	Array.from({ length: n }, (_, i) => {
		const k = (i + 1) / n;
		return {
			x: from.x + (to.x - from.x) * k,
			y: from.y + (to.y - from.y) * k,
			z: from.z + (to.z - from.z) * k
		};
	});

/** The body, in the joint pairs below (a side's offsets start at 0). */
const BODY = -1;
const R = SIDE_START[0];
const L = SIDE_START[1];

describe('the scan is cut into its parts (#2045)', () => {
	const positions = scan();
	const parts = rauParts(positions);

	it('every vertex lands on exactly one part, and every part gets some', () => {
		expect(parts.length).toBe(positions.length / 3);
		const counts = RAU_PARTS.map(() => 0);
		for (const p of parts) {
			expect(p).toBeGreaterThanOrEqual(0);
			expect(p).toBeLessThan(RAU_PARTS.length);
			counts[p]!++;
		}
		for (const [i, n] of counts.entries()) expect(n, RAU_PARTS[i]).toBeGreaterThan(200);
	});

	it('the sides mirror each other: each limb part about as big as its twin', () => {
		const counts = RAU_PARTS.map(() => 0);
		for (const p of parts) counts[p]!++;
		for (let k = 0; k < 5; k++) {
			const right = counts[R + k]!;
			const left = counts[L + k]!;
			expect(Math.abs(right - left) / Math.max(right, left), RAU_PARTS[R + k]).toBeLessThan(0.25);
		}
	});

	it('the right side is +x, its feet the lowest and its forearms the furthest out', () => {
		let footY = 0;
		let footN = 0;
		let foreX = 0;
		let foreN = 0;
		for (let i = 0; i < parts.length; i++) {
			const x = positions[i * 3]!;
			const y = positions[i * 3 + 1]!;
			if (parts[i]! >= R && parts[i]! < L) expect(x).toBeGreaterThanOrEqual(0);
			if (parts[i]! >= L) expect(x).toBeLessThan(0);
			if (parts[i] === R + FOOT) {
				footY += y;
				footN++;
			}
			if (parts[i] === R + FOREARM) {
				foreX += x;
				foreN++;
			}
		}
		expect(footY / footN).toBeLessThan(RAU_RIG.ankle.y);
		expect(foreX / foreN).toBeGreaterThan(RAU_RIG.elbow.x);
	});

	it('each joint sits where its two parts meet: both have vertices close by', () => {
		const pairs: [keyof ReturnType<typeof rauJoints>, number, number][] = [
			['hip', BODY, THIGH],
			['knee', THIGH, SHANK],
			['ankle', SHANK, FOOT],
			['shoulder', BODY, UPPER_ARM],
			['elbow', UPPER_ARM, FOREARM]
		];
		for (const side of [0, 1] as const) {
			const joints = rauJoints(side);
			const at = SIDE_START[side];
			for (const [name, a, b] of pairs) {
				const j = joints[name];
				const ia = a === BODY ? 0 : at + a;
				const ib = at + b;
				const near = (part: number) => {
					let best = Infinity;
					for (let i = 0; i < parts.length; i++) {
						if (parts[i] !== part) continue;
						const d = Math.hypot(
							positions[i * 3]! - j.x,
							positions[i * 3 + 1]! - j.y,
							positions[i * 3 + 2]! - j.z
						);
						if (d < best) best = d;
					}
					return best;
				};
				expect(near(ia), `${name} ${side} to ${RAU_PARTS[ia]}`).toBeLessThan(1.5);
				expect(near(ib), `${name} ${side} to ${RAU_PARTS[ib]}`).toBeLessThan(1.5);
			}
		}
	});

	it('the cuts: a leg below the hip, an arm out past the shoulder, the head and the shoulder armour the body', () => {
		expect(rauPartOf(1.8, -8)).toBe(R + FOOT);
		expect(rauPartOf(-1.8, -5)).toBe(L + SHANK);
		expect(rauPartOf(1.6, -1)).toBe(R + THIGH);
		expect(rauPartOf(5, 3)).toBe(R + UPPER_ARM);
		expect(rauPartOf(-7.2, 2.7)).toBe(L + FOREARM);
		expect(rauPartOf(0, 7.5)).toBe(0);
		expect(rauPartOf(4.6, 5)).toBe(0);
	});
});

describe('its body and limbs follow its thrust (#2045)', () => {
	const hover = fly(steady({ x: 0, y: 0, z: 0 }, 240));
	const cruise = (n: number) =>
		fly([
			...ramp({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 40 }, 60),
			...steady({ x: 0, y: 0, z: 40 }, n)
		]);
	const accelerating = fly(ramp({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 40 }, 60));
	const braking = fly(ramp({ x: 0, y: 0, z: 40 }, { x: 0, y: 0, z: 0 }, 50), cruise(120));

	it('at a hover it settles near upright, legs hanging loose under it', () => {
		const look = rauLook(hover);
		expect(look.pitch).toBeCloseTo(RAU_MOTION.hover, 1);
		expect(Math.abs(look.roll)).toBeLessThan(0.02);
		for (const at of [R, L]) expect(Math.abs(look.parts[at + THIGH]!.pitch)).toBeLessThan(0.1);
	});

	it('forward thrust pitches it forward and trails its legs back', () => {
		const look = rauLook(accelerating);
		const still = rauLook(hover);
		expect(look.pitch).toBeGreaterThan(still.pitch + 0.4);
		for (const at of [R, L]) {
			expect(look.parts[at + THIGH]!.pitch).toBeGreaterThan(0.3);
			expect(look.parts[at + SHANK]!.pitch).toBeGreaterThan(still.parts[at + SHANK]!.pitch);
			// The arms balance: forward, against the legs.
			expect(look.parts[at + UPPER_ARM]!.pitch).toBeLessThan(0);
		}
	});

	it('braking leans it back and swings its legs forward', () => {
		const look = rauLook(braking);
		expect(look.pitch).toBeLessThan(RAU_MOTION.hover);
		for (const at of [R, L]) expect(look.parts[at + THIGH]!.pitch).toBeLessThan(-0.1);
	});

	it('a strafe banks it into the push and swings its legs out opposite', () => {
		const right = rauLook(fly(ramp({ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }, 60)));
		// Banked right: its head toward +x, a negative roll about its forward.
		expect(right.roll).toBeLessThan(-0.15);
		for (const at of [R, L]) expect(right.parts[at + THIGH]!.roll).toBeLessThan(-0.05);
		const left = rauLook(fly(ramp({ x: 0, y: 0, z: 0 }, { x: -30, y: 0, z: 0 }, 60)));
		expect(left.roll).toBeGreaterThan(0.15);
	});

	it('its pitch tracks its thrust: no longer a fixed lean', () => {
		const pitches = [hover, accelerating, cruise(240), braking].map((p) => rauLook(p).pitch);
		expect(Math.max(...pitches) - Math.min(...pitches)).toBeGreaterThan(0.6);
		// Holding a cruise it leans less than while it speeds up, more than at a hover.
		const holding = rauLook(cruise(240)).pitch;
		expect(holding).toBeLessThan(rauLook(accelerating).pitch);
		expect(holding).toBeGreaterThan(rauLook(hover).pitch);
	});

	it('it eases, never snaps: a jolt of a step moves it a little', () => {
		const jolt = fly([{ x: 0, y: 0, z: 60 }], hover);
		expect(Math.abs(rauLook(jolt).pitch - rauLook(hover).pitch)).toBeLessThan(0.05);
	});

	it('its gun arm holds steady while it fires', () => {
		let pose: RauPose = accelerating;
		const at: Vec3 = { x: 0, y: 30, z: 0 };
		for (let i = 0; i < 30; i++)
			pose = stepRauPose(
				pose,
				{ position: at, before: at, orientation: LEVEL, firing: true },
				STEP
			);
		const look = rauLook(pose);
		for (const side of [R, L]) {
			expect(Math.abs(look.parts[side + UPPER_ARM]!.pitch)).toBeLessThan(0.02);
			expect(Math.abs(look.parts[side + FOREARM]!.pitch)).toBeLessThan(0.02);
		}
	});

	it('it is deterministic for a record sequence, and two foes drift apart', () => {
		const path = [
			...ramp({ x: 0, y: 0, z: 0 }, { x: 12, y: 3, z: 30 }, 80),
			...steady({ x: 0, y: 0, z: 0 }, 90)
		];
		expect(fly(path)).toEqual(fly(path));
		expect(rauLook(fly(path))).toEqual(rauLook(fly(path)));
		expect(rauLook(fly(path, null, 1)).parts[R + THIGH]).not.toEqual(
			rauLook(fly(path, null, 2)).parts[R + THIGH]
		);
	});

	it('drawn between steps, it lies between them', () => {
		const a = fly(ramp({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 40 }, 20));
		const before = rauLook(a, 0).pitch;
		const after = rauLook(a, 1).pitch;
		const mid = rauLook(a, 0.5).pitch;
		expect(mid).toBeGreaterThanOrEqual(Math.min(before, after) - 1e-9);
		expect(mid).toBeLessThanOrEqual(Math.max(before, after) + 1e-9);
	});

	it('`?raurig=off` (view) is the kill switch', () => {
		expect(pickRauRig('')).toBe(true);
		expect(pickRauRig('?raurig=off')).toBe(false);
		expect(pickRauRig('?raurig=0')).toBe(false);
		expect(pickRauRig('?raurig=on')).toBe(true);
	});

	it('its rounds leave its guns where they are drawn: the forearms turned by its attitude', () => {
		// At the old fixed pitch (craft.ts, 70°) they are the measured muzzles.
		const old = rauMuzzles({ pitch: (70 * Math.PI) / 180, roll: 0 });
		old.forEach((m, i) => expect(length(sub(m, FOE_MUZZLES.queadluun![i]!))).toBeLessThan(1e-6));
		// At a hover, near upright: the guns out in front at about their modelled height.
		const up = rauMuzzles(rauAttitude(hover));
		expect(up[0]!.z).toBeGreaterThan(4);
		expect(up[0]!.y).toBeGreaterThan(1.5);
		// Its attitude is the look's at the end of the step.
		expect(rauAttitude(accelerating)).toEqual({
			pitch: rauLook(accelerating).pitch,
			roll: rauLook(accelerating).roll
		});
	});
});
