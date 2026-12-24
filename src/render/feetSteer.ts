/**
 * The Fighter's feet steer (#2979, `?feetsteer=on`): the four tail nozzles tilt
 * with the player's stick, and the two main flames lean with them. View only:
 * main.ts reads the step's input record, this turns the nozzles about their own
 * pivots after the clip has posed them, and the flames follow the exits. Flight
 * does not change.
 */
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Nozzle } from '../core/exhaust/nozzles';
import type { InputIntent } from '../core/input/intent';
import { NOZZLE_PART } from './craftPose';
import type { CraftBurner } from './exhaust';

/** How far and how fast. Taste guesses (silhouettes). */
export const FEET_STEER = {
	/** Radians a nozzle tilts at full stick, however many axes are pulled at once. */
	angle: (20 * Math.PI) / 180,
	/** Ms from level to full tilt, and back: quick enough to read as the same instant. */
	ms: 90
} as const;

/** The stick as the feet show it, -1..1 each: nose up, nose right and right wing down are plus. */
export interface FeetSteer {
	readonly pitch: number;
	readonly yaw: number;
	readonly roll: number;
}

export const FEET_LEVEL: FeetSteer = { pitch: 0, yaw: 0, roll: 0 };

/** `?feetsteer=on` (#2979, Options > Experimental): `view`, off by default. */
export function pickFeetSteer(search: string): boolean {
	const raw = new URLSearchParams(search).get('feetsteer')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

const unit = (x: number) => Math.min(1, Math.max(-1, x));

/** Where the feet want to be: with the stick while `flying` (a Fighter the player has the controls of), else level. */
export function feetWant(
	flying: boolean,
	intent: Pick<InputIntent, 'pitch' | 'yaw' | 'roll'> | null
): FeetSteer {
	if (!flying || !intent) return FEET_LEVEL;
	return { pitch: unit(intent.pitch), yaw: unit(intent.yaw), roll: unit(intent.roll) };
}

/** A frame on toward `want`. It lands exactly on it, and is the same object once there. */
export function stepFeet(from: FeetSteer, want: FeetSteer, dtMs: number): FeetSteer {
	const by = Math.max(0, dtMs) / FEET_STEER.ms;
	const toward = (a: number, b: number) => (a < b ? Math.min(b, a + by) : Math.max(b, a - by));
	const pitch = toward(from.pitch, want.pitch);
	const yaw = toward(from.yaw, want.yaw);
	const roll = toward(from.roll, want.roll);
	return pitch === from.pitch && yaw === from.yaw && roll === from.roll
		? from
		: { pitch, yaw, roll };
}

/**
 * One leg's tilt (`side` 1 right, -1 left), radians: the exhaust `up` and
 * `right` of straight aft. Each pushes the tail the way that turns the craft:
 * up to raise the nose, right to turn right, up on the wing that goes down.
 */
export function footTilt(steer: FeetSteer, side: 1 | -1): { up: number; right: number } {
	const up = steer.pitch + side * steer.roll;
	const right = steer.yaw;
	const k = FEET_STEER.angle / Math.max(1, Math.hypot(up, right));
	return { up: up * k, right: right * k };
}

/**
 * The feet's pivots in the model's root frame (glTF: x right, y up, nose -z),
 * as the transforming models have them (./feetSteer.test).
 */
export const FEET_PIVOTS = {
	'Transform:Exhaust.UPPER.R_15': [1.5346, 0.4616, 6.9551],
	'Transform:Exhaust.LOWER.R_18': [1.519, -0.667, 6.9528],
	'Transform:Exhaust.UPPERx.L_139': [-1.3978, 0.4616, 6.9551],
	'Transform:Exhaust.LOWERx.L_142': [-1.4134, -0.667, 6.9528]
} as const satisfies Record<string, readonly [number, number, number]>;

/** The space model's one mesh of all four nozzles, and where they part: x, y in the same frame. */
export const FUSED_NOZZLES = { mesh: 'Object_69', x: 0.11, y: -0.04 } as const;

/** Halfway between a leg's two pivots in the flight frame (x right, y up, z ahead), metres: its flame turns about it. */
export const FLAME_PIVOT = { x: 1.07, y: -0.99, z: -5.82 } as const;

/**
 * The space model (`slice`) has no pivots and its nozzles are one mesh: cuts
 * that into the four, each on a pivot where the transforming models have it.
 * Any other model comes back as it is. Same triangles, so level looks the same.
 */
export function partNozzles(
	meshes: readonly AbstractMesh[],
	nodes: readonly TransformNode[]
): { meshes: readonly AbstractMesh[]; pivots: readonly TransformNode[] } {
	const pivots = nodes.filter((n) => NOZZLE_PART.test(n.name));
	if (pivots.length > 0) return { meshes, pivots };
	const fused = meshes.find((m) => m.name === FUSED_NOZZLES.mesh);
	if (!(fused instanceof Mesh)) return { meshes, pivots };
	const all = VertexData.ExtractFromMesh(fused, true, true);
	const from = all.positions!;
	const index = all.indices!;
	/** Which nozzle a triangle is of, by its middle. */
	const cornerOf = (t: number) => {
		const mid = (axis: number) =>
			(from[index[t]! * 3 + axis]! +
				from[index[t + 1]! * 3 + axis]! +
				from[index[t + 2]! * 3 + axis]!) /
			3;
		return `${mid(1) > FUSED_NOZZLES.y ? 'U' : 'L'}${mid(0) > FUSED_NOZZLES.x ? 'R' : 'L'}`;
	};
	const parts = Object.entries(FEET_PIVOTS).map(([name, at]) => {
		const corner = `${/UPPER/.test(name) ? 'U' : 'L'}${/\.R_/.test(name) ? 'R' : 'L'}`;
		const kept = new Map<number, number>();
		const indices: number[] = [];
		for (let t = 0; t < index.length; t += 3) {
			if (cornerOf(t) !== corner) continue;
			for (let k = 0; k < 3; k++) {
				const v = index[t + k]!;
				if (!kept.has(v)) kept.set(v, kept.size);
				indices.push(kept.get(v)!);
			}
		}
		const order = [...kept.keys()];
		const pick = (data: ArrayLike<number> | null, size: number) =>
			data && Float32Array.from(order.flatMap((v) => range(size).map((k) => data[v * size + k]!)));
		const pivot = new TransformNode(name, fused.getScene());
		pivot.parent = fused.parent;
		pivot.position.copyFromFloats(at[0], at[1], at[2]);
		pivot.rotationQuaternion = Quaternion.Identity();
		const part = fused.clone(`${fused.name} ${corner}`, pivot, true);
		part.makeGeometryUnique();
		const data = new VertexData();
		data.positions = pick(from, 3)!.map((p, i) => p - at[i % 3]!);
		data.normals = pick(all.normals, 3);
		data.tangents = pick(all.tangents, 4);
		data.uvs = pick(all.uvs, 2);
		data.colors = pick(all.colors, 4);
		data.indices = indices;
		data.applyToMesh(part);
		return { pivot, part };
	});
	const rest = meshes.filter((m) => m !== fused);
	fused.dispose();
	return { meshes: [...rest, ...parts.map((p) => p.part)], pivots: parts.map((p) => p.pivot) };
}

const range = (n: number) => Array.from({ length: n }, (_, k) => k);

/** The main nozzles where the tilted feet put them; every other nozzle as it was. */
export function leanFlames(nozzles: readonly Nozzle[], steer: FeetSteer): readonly Nozzle[] {
	if (steer.pitch === 0 && steer.yaw === 0 && steer.roll === 0) return nozzles;
	return nozzles.map((n) => {
		if (n.group !== 'main') return n;
		const side = n.position.x < 0 ? -1 : 1;
		const { up, right } = footTilt(steer, side);
		const turn = (x: number, y: number, z: number) => {
			// Up about the wing axis, then right about the craft's own up, as the pivots below.
			const lifted = y * Math.cos(up) - z * Math.sin(up);
			const aft = z * Math.cos(up) + y * Math.sin(up);
			return {
				x: x * Math.cos(right) - aft * Math.sin(right),
				y: lifted,
				z: aft * Math.cos(right) + x * Math.sin(right)
			};
		};
		const at = { x: side * FLAME_PIVOT.x, y: FLAME_PIVOT.y, z: FLAME_PIVOT.z };
		const p = turn(n.position.x - at.x, n.position.y - at.y, n.position.z - at.z);
		return {
			...n,
			position: { x: at.x + p.x, y: at.y + p.y, z: at.z + p.z },
			direction: turn(n.direction.x, n.direction.y, n.direction.z)
		};
	});
}

export interface FeetView {
	/** The nozzles back where the clip had them: call it before the clip poses. */
	level(): void;
	/** Tilts them from where they are now: call it after the clip has posed. */
	tilt(steer: FeetSteer): void;
}

/** Turns `pivots` and the main flames of `burner`, whose nozzles are `nozzles`. */
export function createFeetView(
	pivots: readonly TransformNode[],
	burner: Pick<CraftBurner, 'aim'> | null,
	nozzles: readonly Nozzle[]
): FeetView {
	const feet = pivots.map((node) => {
		node.rotationQuaternion ??= Quaternion.FromEulerVector(node.rotation);
		const side: 1 | -1 = /\.R_/.test(node.name) ? 1 : -1;
		return { node, side, clip: node.rotationQuaternion.clone() };
	});
	const about = new Quaternion();
	const across = new Quaternion();
	let tilted = false;
	// Null: a craft fetched later takes over a burner the last one may have left leaning.
	let leaned: FeetSteer | null = null;
	const level = () => {
		if (tilted) for (const { node, clip } of feet) node.rotationQuaternion!.copyFrom(clip);
		tilted = false;
	};
	return {
		level,
		tilt(steer) {
			if (steer !== leaned) {
				leaned = steer;
				burner?.aim(leanFlames(nozzles, steer));
			}
			level();
			if (steer.pitch === 0 && steer.yaw === 0 && steer.roll === 0) return;
			for (const { node, side, clip } of feet) {
				clip.copyFrom(node.rotationQuaternion!);
				const { up, right } = footTilt(steer, side);
				// The glTF's frame: aft is +z, up y, right +x.
				Quaternion.RotationAxisToRef(Vector3.Right(), -up, about);
				Quaternion.RotationAxisToRef(Vector3.Up(), right, across);
				across.multiplyInPlace(about);
				across.multiplyToRef(clip, node.rotationQuaternion!);
			}
			tilted = true;
		}
	};
}
