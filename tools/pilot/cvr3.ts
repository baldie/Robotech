/**
 * Rigs the Earth pilot (#2911), the rider in CVR-3 armour that came with
 * David's Cyclone, for the on-foot rig, as rig.ts does his TRELLIS pilot.
 *
 *   npx tsx tools/pilot/cvr3.ts
 *
 * reads  assets/source/cyclone-rider/rider.glb (danyelon's, CC BY 4.0, cut down
 *        by tools/assets/blender/cyclone.py: no head inside the helmet, the
 *        visor painted dark, the fists closed, 22 joints, arms half out)
 * writes assets/source/pilot-cvr3/pilot.glb (one primitive, one 1024 atlas, the
 *        on-foot rig's 23 joints, no clips)
 *
 * Deterministic, as rig.ts is.
 *
 * 1. **The fit.** The rider is 1.95 m with long legs; the on-foot rig's strides
 *    and its feet on the floor are worked out for PILOT_REST's legs. So each
 *    vertex moves with the bones that hold it until the knees, hips and
 *    shoulders are where the rig has them and the arms are as long as the
 *    TRELLIS pilot's, whose hands every held thing is fitted to. The head and
 *    the chest keep their size.
 * 2. **The weights** are the maker's own, his extra joints folded into the
 *    rig's: ribs into the spine, collar bones into the chest, toes into the foot.
 * 3. **The paint** is the maker's, but for its blues: the helmet's shell is red,
 *    the default of the player's colour (core/livery CVR3_SHELL), and the knees
 *    are the armour's green, so it is nobody in particular.
 */
import { NodeIO, type Document } from '@gltf-transform/core';
import sharp from 'sharp';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fromHsl, toHsl, type Rgb } from '../../src/core/livery/livery';
import { add, dot, length, scale, smoothstep, sub, type Vec3 } from '../../src/core/math';
import { atlas, skinnedDocument, type Swatch } from './rig';
import {
	bindPose,
	forward,
	modelRest,
	PILOT_JOINTS,
	type Landmarks,
	type PilotJoint
} from './skeleton';
import { toward, topFour } from './weights';

export const SOURCE = 'assets/source/cyclone-rider/rider.glb';
export const OUTPUT = 'assets/source/pilot-cvr3/pilot.glb';

type Side = 'L' | 'R';

/** The rider's heights (m) and where each goes: sole, knee, hip, chest, shoulder, head joint. */
const HEIGHTS: readonly (readonly [number, number])[] = [
	[0, 0],
	[0.658, 0.525],
	[1.098, 0.92],
	[1.352, 1.2],
	[1.553, 1.39],
	[1.674, 1.52]
];
/** The TRELLIS pilot's arms (m), which the held things are fitted to, and how far out the shoulder is. */
const ARM = { shoulder: 0.185, upper: 0.227, lower: 0.255 } as const;
/** How thick each part of the leg stays. The shin's armour is slimmer before and behind, or its cap kneels in the floor.
 * The boots are the rider's 0.40 m, over the rig's 0.32 m sole: shortened, and set back under the ankle.
 */
const LEG = {
	thigh: 0.95,
	shin: { x: 0.9, z: 0.8 },
	foot: { x: 0.9, z: 0.85, back: 0.03 }
} as const;
const HAND = 0.92;
/** The rig's ankle height (PILOT_REST): inside the boot. */
const ANKLE = 0.08;

/**
 * The knee's cap stands well over and ahead of the joint, all on the shin: kneeling, it went
 * through the floor. Its share for the thigh, eased in from below the knee to over it (the
 * rider's metres): it turns half as far as the shin, as a kneecap does.
 */
const KNEECAP = { from: 0.6, to: 0.7, share: 0.5 } as const;

/** The rider's sheets on its own 2048 atlas (cyclone.py RIDER_SHEETS), px, and the share of its pixels each keeps. */
const SOURCE_ATLAS = 2048;
const SHEETS: Readonly<
	Record<string, readonly [x: number, y: number, edge: number, keep: number]>
> = {
	helmet: [0, 0, 1024, 1],
	chest: [1024, 0, 1024, 0.9],
	waist: [0, 1024, 512, 1],
	legs: [512, 1024, 512, 1],
	shoe: [1024, 1024, 512, 1],
	arms: [1536, 1024, 512, 1],
	shoulders: [0, 1536, 256, 1],
	thighs: [256, 1536, 256, 1],
	ribs: [0, 1792, 256, 1],
	gloves: [256, 1792, 128, 0.1],
	neck: [384, 1792, 128, 0.1],
	// The knit under the armour: one weave all over.
	knitBody: [512, 1536, 512, 0.5],
	knitArm: [1024, 1536, 512, 0.5],
	knitLeg: [1536, 1536, 512, 0.5]
};

/** The rider's joints that the rig has no name for, and the one each is folded into. */
const FOLDED: Readonly<Record<string, PilotJoint>> = {
	ribs: 'spine',
	shoulder_L: 'chest',
	shoulder_R: 'chest',
	toe_L: 'foot_L',
	toe_R: 'foot_R'
};
const jointOf = (name: string): PilotJoint => {
	const j = FOLDED[name] ?? (name as PilotJoint);
	if (!PILOT_JOINTS.includes(j)) throw new Error(`cvr3: the rig has no joint ${name}`);
	return j;
};

/** A height of the rider's, on the rig. */
export function heightOf(y: number): number {
	const k = Math.max(
		1,
		HEIGHTS.findIndex(([from]) => y < from)
	);
	const last = HEIGHTS.length - 1;
	if (y >= HEIGHTS[last]![0]) return HEIGHTS[last]![1] + y - HEIGHTS[last]![0];
	const [a, b] = [HEIGHTS[k - 1]!, HEIGHTS[k]!];
	return a[1] + ((y - a[0]) * (b[1] - a[1])) / (b[0] - a[0]);
}

/** `p` moved with a bone that ran from `from` toward `along`, now from `to` and `k` times as long. */
function stretched(p: Vec3, from: Vec3, along: Vec3, to: Vec3, k: number): Vec3 {
	const d = sub(p, from);
	return add(add(to, d), scale(along, (k - 1) * dot(d, along)));
}

/** Where each joint's flesh goes, and the limbs' joints when it has. */
export function fit(at: Readonly<Record<string, Vec3>>): {
	marks: Landmarks;
	moved: (joint: PilotJoint, p: Vec3) => Vec3;
} {
	const trunk = (p: Vec3): Vec3 => ({ ...p, y: heightOf(p.y) });
	const arm = (s: Side) => {
		const [shoulder, elbow, wrist] = [
			at[`upper_arm_${s}`]!,
			at[`lower_arm_${s}`]!,
			at[`hand_${s}`]!
		];
		const upper = toward(shoulder, elbow);
		const lower = toward(elbow, wrist);
		const S = { ...trunk(shoulder), x: Math.sign(shoulder.x) * ARM.shoulder };
		const E = add(S, scale(upper, ARM.upper));
		const W = add(E, scale(lower, ARM.lower));
		const k = [
			ARM.upper / length(sub(elbow, shoulder)),
			ARM.lower / length(sub(wrist, elbow))
		] as const;
		return {
			S,
			E,
			W,
			upper: (p: Vec3) => stretched(p, shoulder, upper, S, k[0]),
			lower: (p: Vec3) => stretched(p, elbow, lower, E, k[1]),
			hand: (p: Vec3) => add(W, scale(sub(p, wrist), HAND))
		};
	};
	const arms = { L: arm('L'), R: arm('R') };
	/** Thinner about the line of the leg, hip to knee to ankle. */
	const leg = (s: Side, p: Vec3, kx: number, kz: number, back = 0): Vec3 => {
		const [hip, knee, ankle] = [at[`upper_leg_${s}`]!, at[`lower_leg_${s}`]!, at[`foot_${s}`]!];
		const [a, b] = p.y > knee.y ? [hip, knee] : [knee, ankle];
		const t = Math.min(1, Math.max(0, (p.y - a.y) / (b.y - a.y)));
		const x = a.x + (b.x - a.x) * t;
		const z = a.z + (b.z - a.z) * t;
		return { x: x + (p.x - x) * kx, y: heightOf(p.y), z: z + (p.z - z) * kz - back };
	};
	const both = (f: (s: Side) => Vec3) => ({ L: f('L'), R: f('R') });
	return {
		marks: {
			shoulder: both((s) => arms[s].S),
			elbow: both((s) => arms[s].E),
			wrist: both((s) => arms[s].W),
			knee: both((s) => trunk(at[`lower_leg_${s}`]!)),
			ankle: both((s) => ({ ...at[`foot_${s}`]!, y: ANKLE }))
		},
		moved(joint, p) {
			const s = joint.slice(-1) as Side;
			switch (joint.slice(0, -2)) {
				case 'upper_arm':
					return arms[s].upper(p);
				case 'lower_arm':
					return arms[s].lower(p);
				case 'hand':
					return arms[s].hand(p);
				case 'upper_leg':
					return leg(s, p, LEG.thigh, LEG.thigh);
				case 'lower_leg':
					return leg(s, p, LEG.shin.x, LEG.shin.z);
				case 'foot':
					return leg(s, p, LEG.foot.x, LEG.foot.z, LEG.foot.back);
				default:
					return trunk(p);
			}
		}
	};
}

/** The blues of the maker's paint: the helmet's shell and the knees. */
const isBlue = (h: number, chroma: number) => h > 170 && h < 265 && chroma > 0.08;

/** The maker's paint with its blues turned: the shell to the player's red, the knees to the armour's green. */
export function repaint(sheet: string, rgb: Rgb): Rgb {
	if (sheet !== 'helmet' && sheet !== 'legs') return rgb;
	const [h, s, l] = toHsl(rgb);
	const chroma = Math.max(...rgb) - Math.min(...rgb);
	if (!isBlue(h, chroma)) return rgb;
	if (sheet === 'legs') return fromHsl([96, 0.2, Math.min(0.62, l * 1.05)]);
	// Eased in by its own strength, so the pale plates' cool grey stays pale.
	const k = smoothstep(0.12, 0.3, chroma);
	const red = fromHsl([2, Math.max(s, 0.68), l * 0.92]);
	const grey = fromHsl([h, s * 0.4, l]);
	return [0, 1, 2].map((c) => grey[c]! * (1 - k) + red[c]! * k) as unknown as Rgb;
}

/** The rigged model, as a document. */
export async function rigCvr3(source: Uint8Array): Promise<Document> {
	const src = await new NodeIO().readBinary(source);
	const prim = src.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
	const skin = src.getRoot().listSkins()[0]!;
	const names = skin.listJoints().map((j) => j.getName());
	const at = Object.fromEntries(
		skin.listJoints().map((j) => {
			const [x, y, z] = j.getWorldTranslation();
			return [j.getName(), { x, y, z }];
		})
	);
	const read = (s: string) => prim.getAttribute(s)!.getArray()!;
	const [P, N, U, J, W] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map(read);
	const count = P!.length / 3;

	const { marks, moved } = fit(at);
	const rest = modelRest(marks);
	const bind = forward(rest, bindPose(rest, marks));

	const positions = new Float32Array(count * 3);
	const joints = new Uint8Array(count * 4);
	const weights = new Float32Array(count * 4);
	for (let v = 0; v < count; v++) {
		const held = new Map<PilotJoint, number>();
		for (let k = 0; k < 4; k++) {
			const w = W![v * 4 + k]!;
			if (w <= 0) continue;
			const j = jointOf(names[J![v * 4 + k]!]!);
			held.set(j, (held.get(j) ?? 0) + w);
		}
		const p = { x: P![v * 3]!, y: P![v * 3 + 1]!, z: P![v * 3 + 2]! };
		for (const s of ['L', 'R'] as const) {
			const shin = held.get(`lower_leg_${s}`);
			const give = KNEECAP.share * smoothstep(KNEECAP.from, KNEECAP.to, p.y);
			if (!shin || !give) continue;
			held.set(`lower_leg_${s}`, shin * (1 - give));
			held.set(`upper_leg_${s}`, (held.get(`upper_leg_${s}`) ?? 0) + shin * give);
		}
		const four = topFour(held, PILOT_JOINTS);
		joints.set(four.joints, v * 4);
		weights.set(four.weights, v * 4);
		let to: Vec3 = { x: 0, y: 0, z: 0 };
		four.joints.forEach((j, k) => {
			if (four.weights[k]) to = add(to, scale(moved(PILOT_JOINTS[j]!, p), four.weights[k]!));
		});
		positions.set([to.x, to.y, to.z], v * 3);
	}

	// Each vertex's sheet, and how much of the sheet the model uses.
	const sheetNames = Object.keys(SHEETS);
	const used = new Map<string, { x0: number; y0: number; x1: number; y1: number }>();
	const sheetOf: string[] = [];
	for (let v = 0; v < count; v++) {
		const x = U![v * 2]! * SOURCE_ATLAS;
		const y = U![v * 2 + 1]! * SOURCE_ATLAS;
		const name = sheetNames.find((n) => {
			const [sx, sy, edge] = SHEETS[n]!;
			return x >= sx && x <= sx + edge && y >= sy && y <= sy + edge;
		});
		if (!name) throw new Error(`cvr3: a corner at ${x}, ${y} is on no sheet`);
		sheetOf.push(name);
		const b = used.get(name) ?? { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
		used.set(name, {
			x0: Math.min(b.x0, Math.floor(x)),
			y0: Math.min(b.y0, Math.floor(y)),
			x1: Math.max(b.x1, Math.ceil(x)),
			y1: Math.max(b.y1, Math.ceil(y))
		});
	}
	const paint = sharp(Buffer.from(src.getRoot().listTextures()[0]!.getImage()!)).ensureAlpha();
	const list: Swatch[] = [];
	for (const [name, b] of used) {
		// A flat colour's corners all lie on one point: a few texels round it.
		if (b.x1 - b.x0 < 8) {
			b.x0 -= 4;
			b.x1 = b.x0 + 8;
		}
		if (b.y1 - b.y0 < 8) {
			b.y0 -= 4;
			b.y1 = b.y0 + 8;
		}
		const keep = b.x1 - b.x0 > 8 ? SHEETS[name]![3] : 1;
		const width = Math.max(8, Math.round((b.x1 - b.x0) * keep));
		const height = Math.max(8, Math.round((b.y1 - b.y0) * keep));
		const rgba = await paint
			.clone()
			.extract({ left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 })
			.resize(width, height, { fit: 'fill' })
			.raw()
			.toBuffer();
		for (let i = 0; i < rgba.length; i += 4) {
			const c = repaint(name, [rgba[i]! / 255, rgba[i + 1]! / 255, rgba[i + 2]! / 255]);
			for (let k = 0; k < 3; k++) rgba[i + k] = Math.round(c[k]! * 255);
		}
		list.push({ material: name, width, height, rgba });
	}
	const { png, places } = await atlas(list);
	const uvs = new Float32Array(count * 2);
	for (let v = 0; v < count; v++) {
		const b = used.get(sheetOf[v]!)!;
		const place = places.get(sheetOf[v]!)!;
		uvs[v * 2] = place.u + ((U![v * 2]! * SOURCE_ATLAS - b.x0) / (b.x1 - b.x0)) * place.w;
		uvs[v * 2 + 1] = place.v + ((U![v * 2 + 1]! * SOURCE_ATLAS - b.y0) / (b.y1 - b.y0)) * place.h;
	}
	const shell = places.get('helmet')!;
	console.log(
		`cvr3: the helmet's sheet is at u ${shell.u.toFixed(4)}..${(shell.u + shell.w).toFixed(4)}, ` +
			`v ${shell.v.toFixed(4)}..${(shell.v + shell.h).toFixed(4)} (core/livery CVR3_SHELL)`
	);

	return skinnedDocument({
		name: 'pilot',
		generator: 'tools/pilot/cvr3.ts (#2911)',
		positions,
		normals: Float32Array.from(N!),
		uvs,
		joints,
		weights,
		indices: [...prim.getIndices()!.getArray()!],
		png,
		rest,
		bind
	});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const root = resolve(import.meta.dirname, '../..');
	const doc = await rigCvr3(new Uint8Array(await readFile(resolve(root, SOURCE))));
	const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
	await mkdir(dirname(resolve(root, OUTPUT)), { recursive: true });
	await new NodeIO().write(resolve(root, OUTPUT), doc);
	const at = prim.getAttribute('POSITION')!;
	console.log(
		`cvr3: ${OUTPUT}: ${prim.getIndices()!.getCount() / 3} triangles, ` +
			`${at.getCount()} vertices, ${PILOT_JOINTS.length} joints, ` +
			`${(at.getMax([])[1]! - at.getMin([])[1]!).toFixed(3)} m tall`
	);
}
