/**
 * Fits the Earth pilot's body (#3401), EricBlend's print of the CVR-3 suit, to both
 * skeletons that wear it: the on-foot rig, and the Cyclone's rider with its change.
 *
 *   npx tsx tools/pilot/suit.ts
 *
 * reads  assets/source/earth-pilot/suit.glb (painted, slimmed and jointed by
 *        tools/assets/blender/earth_pilot.py, standing as it was printed)
 *        assets/source/cyclone-rider/rider.glb (danyelon's: its 22 joints and its
 *        clip `Change`, nothing of its mesh or paint)
 * writes assets/source/earth-pilot/pilot.glb (the on-foot rig's 23 joints, no clip)
 *        assets/source/earth-rider/rider.glb (the rider's joints and clip)
 *
 * Deterministic, as rig.ts is.
 *
 * The print is nobody's proportions but its own, and each skeleton's lengths are fixed: the
 * pilot's strides and the rider's seat are worked out for them. So each corner moves with the
 * bones that hold it until every joint is where the skeleton has it, limbs along the lines
 * they were printed on. The skin is bound in that pose, arms down and feet apart, while the
 * joints keep the skeleton's own rest.
 */
import { NodeIO, type Document } from '@gltf-transform/core';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
	add,
	dot,
	length,
	multiply,
	rotateVector,
	scale,
	sub,
	type Quat,
	type Vec3
} from '../../src/core/math';
import { skinnedDocument } from './rig';
import {
	between,
	bindPose,
	forward,
	IDENTITY,
	inverseBind,
	modelRest,
	PILOT_JOINTS,
	type Landmarks,
	type PilotJoint
} from './skeleton';
import { toward } from './weights';

export const SUIT = 'assets/source/earth-pilot/suit.glb';
export const RIDER = 'assets/source/cyclone-rider/rider.glb';
export const PILOT_OUTPUT = 'assets/source/earth-pilot/pilot.glb';
export const RIDER_OUTPUT = 'assets/source/earth-rider/rider.glb';

type Side = 'L' | 'R';
const SIDES = ['L', 'R'] as const;
type Places = Readonly<Record<string, Vec3>>;

/** How a skeleton wears the suit. Lengths in m; sizes are times the suit's own. */
export interface Wearer {
	/** Each joint's place at rest: every joint's rest turn is none. */
	readonly rest: Places;
	/** The trunk, the arms and the hands. */
	readonly size: number;
	/** The legs, across and front to back. */
	readonly thigh: readonly [x: number, z: number];
	readonly shin: readonly [x: number, z: number];
	readonly foot: readonly [x: number, z: number];
}

/** The TRELLIS pilot's arms (#2911), which every held thing is fitted to. */
const ARM = { x: 0.185, y: 1.39, z: -0.045, upper: 0.227, lower: 0.255 } as const;

type Move = (p: Vec3) => Vec3;

/** Where each joint's flesh goes, and every limb joint when it has. */
export function wear(
	at: Places,
	{ rest, size, thigh, shin, foot }: Wearer
): { marks: Landmarks; moves: Readonly<Record<string, Move>> } {
	// Up the trunk: hip, shoulder and head go where the skeleton has them, and forward or back with them.
	const levels = (['upper_leg_L', 'upper_arm_L', 'head'] as const).map((j) => ({
		from: at[j]!,
		to: rest[j]!
	}));
	const trunk: Move = (p) => {
		const [a, b] = p.y < levels[1]!.from.y ? [levels[0]!, levels[1]!] : [levels[1]!, levels[2]!];
		const t = (p.y - a.from.y) / (b.from.y - a.from.y);
		const mix = (u: number, v: number) => u + (v - u) * t;
		const held = Math.min(1, Math.max(0, t));
		const back = (l: (typeof levels)[number]) => l.to.z - l.from.z * size;
		// The head keeps its size over its joint; below the hip, the hip plate its own.
		const y =
			t > 1 && b === levels[2]
				? b.to.y + (p.y - b.from.y) * size
				: t < 0
					? a.to.y + (p.y - a.from.y) * size
					: mix(a.to.y, b.to.y);
		return { x: p.x * size, y, z: p.z * size + back(a) + (back(b) - back(a)) * held };
	};
	/** With a bone that ran from `a` toward `b`: now from `to`, `long` times as long, `across` as thick. */
	const bone = (
		a: Vec3,
		b: Vec3,
		to: Vec3,
		long: number,
		[x, z]: readonly [number, number]
	): Move => {
		const line = toward(a, b);
		return (p) => {
			const d = sub(p, a);
			const far = dot(d, line);
			const off = sub(d, scale(line, far));
			return add(add(to, scale(line, far * long)), { x: off.x * x, y: off.y * x, z: off.z * z });
		};
	};
	const moves: Record<string, Move> = {};
	for (const j of ['hips', 'spine', 'chest', 'neck', 'head']) moves[j] = trunk;
	const both = {} as Record<Side, Record<keyof Landmarks, Vec3>>;
	for (const s of SIDES) {
		const [S, E, W] = [at[`upper_arm_${s}`]!, at[`lower_arm_${s}`]!, at[`hand_${s}`]!];
		const reach = (a: string, b: string) => length(sub(rest[`${b}_${s}`]!, rest[`${a}_${s}`]!));
		const shoulder = rest[`upper_arm_${s}`]!;
		const upper = reach('upper_arm', 'lower_arm');
		const lower = reach('lower_arm', 'hand');
		const elbow = add(shoulder, scale(toward(S, E), upper));
		const wrist = add(elbow, scale(toward(E, W), lower));
		const thick = [size, size] as const;
		moves[`upper_arm_${s}`] = bone(S, E, shoulder, upper / length(sub(E, S)), thick);
		moves[`lower_arm_${s}`] = bone(E, W, elbow, lower / length(sub(W, E)), thick);
		moves[`hand_${s}`] = (p) => add(wrist, scale(sub(p, W), size));

		const [H, K, F] = [at[`upper_leg_${s}`]!, at[`lower_leg_${s}`]!, at[`foot_${s}`]!];
		const hip = rest[`upper_leg_${s}`]!;
		// The shank keeps its make-up, sole to knee; the ankle turns where the skeleton has it, low in the boot.
		const tall = rest[`lower_leg_${s}`]!.y / K.y;
		const down = rest[`foot_${s}`]!.y / tall;
		const A = add(K, scale(sub(F, K), (K.y - down) / (K.y - F.y)));
		const knee = add(hip, scale(toward(H, K), reach('upper_leg', 'lower_leg')));
		const ankle = add(knee, scale(toward(K, A), reach('lower_leg', 'foot')));
		moves[`upper_leg_${s}`] = bone(H, K, hip, length(sub(knee, hip)) / length(sub(K, H)), thigh);
		moves[`lower_leg_${s}`] = bone(K, A, knee, length(sub(ankle, knee)) / length(sub(A, K)), shin);
		moves[`foot_${s}`] = (p) => {
			const d = sub(p, A);
			return add(ankle, { x: d.x * foot[0], y: d.y * tall, z: d.z * foot[1] });
		};
		both[s] = { shoulder, elbow, wrist, knee, ankle };
	}
	const pair = (k: keyof Landmarks) => ({ L: both.L[k], R: both.R[k] });
	return {
		marks: {
			shoulder: pair('shoulder'),
			elbow: pair('elbow'),
			wrist: pair('wrist'),
			knee: pair('knee'),
			ankle: pair('ankle')
		},
		moves
	};
}

interface Suit {
	readonly names: readonly string[];
	readonly at: Places;
	readonly positions: ArrayLike<number>;
	readonly normals: ArrayLike<number>;
	readonly uvs: ArrayLike<number>;
	readonly joints: ArrayLike<number>;
	readonly weights: ArrayLike<number>;
	readonly indices: readonly number[];
	readonly png: Uint8Array;
}

async function readSuit(file: Uint8Array): Promise<Suit> {
	const root = (await new NodeIO().readBinary(file)).getRoot();
	const prim = root.listMeshes()[0]!.listPrimitives()[0]!;
	const read = (s: string) => prim.getAttribute(s)!.getArray()!;
	const joints = root.listSkins()[0]!.listJoints();
	return {
		names: joints.map((j) => j.getName()),
		at: placesOf(joints),
		positions: read('POSITION'),
		normals: read('NORMAL'),
		uvs: read('TEXCOORD_0'),
		joints: read('JOINTS_0'),
		weights: read('WEIGHTS_0'),
		indices: [...prim.getIndices()!.getArray()!],
		png: root.listTextures()[0]!.getImage()!
	};
}

const placesOf = (
	joints: readonly { getName(): string; getWorldTranslation(): readonly number[] }[]
): Record<string, Vec3> =>
	Object.fromEntries(
		joints.map((j) => {
			const [x, y, z] = j.getWorldTranslation();
			return [j.getName(), { x: x!, y: y!, z: z! }];
		})
	);

/** The suit's skin moved with its bones, its joints numbered as `order` has them. */
function moved(suit: Suit, moves: Readonly<Record<string, Move>>, order: readonly string[]) {
	const count = suit.positions.length / 3;
	const positions = new Float32Array(count * 3);
	const normals = new Float32Array(count * 3);
	const joints = new Uint8Array(count * 4);
	const place = (v: number, p: Vec3): Vec3 => {
		let to: Vec3 = { x: 0, y: 0, z: 0 };
		for (let k = 0; k < 4; k++) {
			const w = suit.weights[v * 4 + k]!;
			if (w) to = add(to, scale(moves[suit.names[suit.joints[v * 4 + k]!]!]!(p), w));
		}
		return to;
	};
	for (let v = 0; v < count; v++) {
		const [x, y, z] = [0, 1, 2].map((k) => suit.positions[v * 3 + k]!) as [number, number, number];
		const n = { x: suit.normals[v * 3]!, y: suit.normals[v * 3 + 1]!, z: suit.normals[v * 3 + 2]! };
		const p = { x, y, z };
		const to = place(v, p);
		positions.set([to.x, to.y, to.z], v * 3);
		// The normal of the surface as moved: square to two short steps along it.
		const side = Math.abs(n.y) < 0.9 ? { x: -n.z, y: 0, z: n.x } : { x: 0, y: n.z, z: -n.y };
		const a = scale(side, 1e-3 / length(side));
		const b = {
			x: n.y * a.z - n.z * a.y,
			y: n.z * a.x - n.x * a.z,
			z: n.x * a.y - n.y * a.x
		};
		const [u, w] = [sub(place(v, add(p, a)), to), sub(place(v, add(p, b)), to)];
		const m = { x: u.y * w.z - u.z * w.y, y: u.z * w.x - u.x * w.z, z: u.x * w.y - u.y * w.x };
		const l = length(m);
		normals.set([m.x / l, m.y / l, m.z / l], v * 3);
		for (let k = 0; k < 4; k++) {
			if (!suit.weights[v * 4 + k]) continue;
			const j = order.indexOf(suit.names[suit.joints[v * 4 + k]!]!);
			if (j < 0) throw new Error(`suit: no joint ${suit.names[suit.joints[v * 4 + k]!]}`);
			joints[v * 4 + k] = j;
		}
	}
	return { positions, normals, joints };
}

/** The pilot on foot: the on-foot rig's joints, as the CVR-3 pilot before it had them. */
export async function fitPilot(file: Uint8Array): Promise<Document> {
	const suit = await readSuit(file);
	// The rig's own rest, with this pilot's arms straight out as its T-pose has them.
	const out = (s: Side, x: number): Vec3 => ({ x: s === 'L' ? x : -x, y: ARM.y, z: ARM.z });
	const each = (x: number) => ({ L: out('L', x), R: out('R', x) });
	const nowhere = each(0);
	const rig = modelRest({
		shoulder: each(ARM.x),
		elbow: each(ARM.x + ARM.upper),
		wrist: each(ARM.x + ARM.upper + ARM.lower),
		knee: nowhere,
		ankle: nowhere
	});
	const still = Object.fromEntries(PILOT_JOINTS.map((j) => [j, IDENTITY])) as Record<
		PilotJoint,
		Quat
	>;
	const places = forward(rig, still);
	const rest = Object.fromEntries(PILOT_JOINTS.map((j) => [j, places[j].at]));
	const { marks, moves } = wear(suit.at, {
		rest,
		size: 1.05,
		thigh: [1, 1],
		shin: [0.95, 0.88],
		foot: [0.95, 0.9]
	});
	const skin = moved(suit, moves, PILOT_JOINTS);
	return skinnedDocument({
		name: 'pilot',
		generator: 'tools/pilot/suit.ts (#3401)',
		...skin,
		uvs: Float32Array.from(suit.uvs),
		weights: Float32Array.from(suit.weights),
		indices: suit.indices,
		png: suit.png,
		rest: rig,
		bind: forward(rig, bindPose(rig, marks))
	});
}

/** The Cyclone's rider: danyelon's joints and `Change`, in this suit. */
export async function fitRider(file: Uint8Array, rider: Uint8Array): Promise<Document> {
	const suit = await readSuit(file);
	const doc = await new NodeIO().readBinary(rider);
	const root = doc.getRoot();
	const skin = root.listSkins()[0]!;
	const joints = skin.listJoints();
	const names = joints.map((j) => j.getName());
	const rest = placesOf(joints);
	const { marks, moves } = wear(suit.at, {
		rest,
		size: 1.1,
		thigh: [1.05, 1.05],
		shin: [1.02, 0.98],
		foot: [1.02, 0.98]
	});
	const { positions, normals, joints: held } = moved(suit, moves, names);

	// Each limb's joints turned from rest to the line it was printed on; the rest stand as they are.
	const bind = new Map<string, { at: Vec3; turn: Quat }>(
		names.map((n) => [n, { at: rest[n]!, turn: IDENTITY }])
	);
	for (const s of SIDES) {
		const line = (a: string, b: string) => sub(rest[`${b}_${s}`]!, rest[`${a}_${s}`]!);
		const chain = (
			[a, b, c]: readonly [string, string, string],
			[A, B, C]: readonly [Vec3, Vec3, Vec3],
			level: boolean
		) => {
			const first = between(line(a, b), sub(B, A));
			const second = multiply(between(rotateVector(first, line(b, c)), sub(C, B)), first);
			bind.set(`${a}_${s}`, { at: A, turn: first });
			bind.set(`${b}_${s}`, { at: B, turn: second });
			bind.set(`${c}_${s}`, { at: C, turn: level ? IDENTITY : second });
		};
		chain(
			['upper_arm', 'lower_arm', 'hand'],
			[marks.shoulder[s], marks.elbow[s], marks.wrist[s]],
			false
		);
		chain(
			['upper_leg', 'lower_leg', 'foot'],
			[rest[`upper_leg_${s}`]!, marks.knee[s], marks.ankle[s]],
			true
		);
	}

	const old = root.listMeshes()[0]!.listPrimitives()[0]!;
	const count = positions.length / 3;
	const set = (s: string, array: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>) =>
		old.getAttribute(s)!.setNormalized(false).setArray(array);
	set('POSITION', positions);
	set('NORMAL', normals);
	set('TEXCOORD_0', Float32Array.from(suit.uvs));
	set('JOINTS_0', held);
	set('WEIGHTS_0', Float32Array.from(suit.weights));
	old
		.getIndices()!
		.setArray(count < 65536 ? Uint16Array.from(suit.indices) : Uint32Array.from(suit.indices));
	const ibm = new Float32Array(names.length * 16);
	names.forEach((n, k) => ibm.set(inverseBind(bind.get(n)!.at, bind.get(n)!.turn), k * 16));
	skin.getInverseBindMatrices()!.setArray(ibm);
	root
		.listTextures()[0]!
		.setImage(suit.png as Uint8Array<ArrayBuffer>)
		.setMimeType('image/png');
	root.getAsset().generator = 'tools/pilot/suit.ts (#3401)';
	return doc;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const root = resolve(import.meta.dirname, '../..');
	const read = async (path: string) => new Uint8Array(await readFile(resolve(root, path)));
	const suit = await read(process.argv[2] ?? SUIT);
	const out = process.argv[3];
	for (const [path, doc] of [
		[PILOT_OUTPUT, await fitPilot(suit)],
		[RIDER_OUTPUT, await fitRider(suit, await read(RIDER))]
	] as const) {
		const to = out ? resolve(out, path.split('/').at(-1)!) : resolve(root, path);
		await mkdir(dirname(to), { recursive: true });
		await new NodeIO().write(to, doc);
		const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
		const at = prim.getAttribute('POSITION')!;
		console.log(
			`suit: ${to}: ${prim.getIndices()!.getCount() / 3} triangles, ${at.getCount()} vertices, ` +
				`${(at.getMax([])[1]! - at.getMin([])[1]!).toFixed(3)} m tall as bound`
		);
	}
}
