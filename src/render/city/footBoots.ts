// The armour's boots out of its file (#4277, ./bigBoots), for the rider on foot to wear.
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { FloatArray } from '@babylonjs/core/types';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { cross, dot, sub, type Vec3 } from '../../core/math';
import { bootsOf, BOOT_TOP, heldFrom, type Boots, type Side } from './bigBoots';
import type { JointAt } from './cycloneRider';
import { shareRand } from './randModel';
import { SMUDGED_ATTR } from './riderSmudges';

/** The place in a mesh's bones, as its corners name them, of the one on joint `name`. */
export const boneOf = (mesh: AbstractMesh, name: string): number =>
	mesh.skeleton?.bones.find((b) => (b.getTransformNode()?.name ?? b.name) === name)?.getIndex() ??
	-1;

/** Where each boot's corners are in the armour's file. */
export function bootCorners(shell: AbstractMesh): Record<Side, Vec3[]> {
	const at = shell.getVerticesData('position')!;
	const by = shell.getVerticesData('matricesIndices')!;
	const of = (side: Side): Vec3[] => {
		const bone = boneOf(shell, `foot_${side}`);
		const out: Vec3[] = [];
		for (let v = 0; v < at.length / 3; v++)
			if (by[v * 4] === bone) out.push({ x: at[v * 3]!, y: at[v * 3 + 1]!, z: at[v * 3 + 2]! });
		return out;
	};
	return { L: of('L'), R: of('R') };
}

/** What the pilot's shader is given over a prop's to draw them: their picture's paint, and where each corner is in the armour's file, for the smudges. */
export const SUIT_AT = 'suitAt';

export interface FootBoots {
	readonly boots: Boots;
	readonly map: BaseTexture;
	/** Whether the picture's colour is read linear. */
	readonly linear: boolean;
	/** One boot's faces, in the frame it is held in. */
	readonly parts: Readonly<Record<Side, BootPart>>;
	release(): void;
}
export interface BootPart {
	readonly positions: number[];
	readonly normals: number[];
	readonly uvs: number[];
	readonly suitAt: number[];
	readonly indices: number[];
}

/** The two boots of the armour's file, which the Cyclone shares (./randModel `shareRand`). */
export async function loadFootBoots(scene: Scene): Promise<FootBoots> {
	const { file, release } = shareRand(scene);
	const shell = (await file).meshes.find((m) => m.name.endsWith('shell')) as Mesh;
	closeTops(shell);
	const map = (shell.material as PBRMaterial).albedoTexture!;
	return {
		...bootsFrom(shell),
		map,
		linear: map.getInternalTexture()?._useSRGBBuffer ?? false,
		release
	};
}

/** The two boots on the armour's mesh, in the frame each is held in. */
export function bootsFrom(shell: AbstractMesh): Pick<FootBoots, 'boots' | 'parts'> {
	const place = (side: Side): JointAt => {
		const bone = shell.skeleton!.bones.find((b) => b.getIndex() === boneOf(shell, `foot_${side}`))!;
		const { x, y, z } = bone.getAbsoluteInverseBindMatrix().getTranslation();
		return { at: { x: -x, y: -y, z: -z }, turn: { x: 0, y: 0, z: 0, w: 1 } };
	};
	return {
		boots: bootsOf(bootCorners(shell), { L: place('L'), R: place('R') }),
		parts: { L: partOf(shell, 'L'), R: partOf(shell, 'R') }
	};
}

function partOf(shell: AbstractMesh, side: Side): BootPart {
	const [at, normal, uv, by] = ['position', 'normal', 'uv', 'matricesIndices'].map((kind) =>
		shell.getVerticesData(kind)!
	) as [FloatArray, FloatArray, FloatArray, FloatArray];
	const bone = boneOf(shell, `foot_${side}`);
	const part: BootPart = { positions: [], normals: [], uvs: [], suitAt: [], indices: [] };
	const own = new Map<number, number>();
	const index = shell.getIndices()!;
	for (let i = 0; i < index.length; i += 3) {
		if (by[index[i]! * 4] !== bone) continue;
		for (const v of [index[i]!, index[i + 1]!, index[i + 2]!]) {
			let n = own.get(v);
			if (n === undefined) {
				own.set(v, (n = own.size));
				const [x, y, z] = [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!];
				const p = heldFrom(side, { x, y, z });
				part.positions.push(p.x, p.y, p.z);
				part.suitAt.push(x, y, z);
				part.normals.push(normal[v * 3]!, normal[v * 3 + 1]!, normal[v * 3 + 2]!);
				part.uvs.push(uv[v * 2]!, uv[v * 2 + 1]!);
			}
			part.indices.push(n);
		}
	}
	return part;
}

/** Round a boot's top, how many corners close it; how far under its rim (m), and how far into its wall. */
const COLLAR = {
	sides: 16,
	under: 0.022,
	into: 0.006,
	least: 0.1,
	most: 0.24,
	rim: 0.045
} as const;
const collared = new WeakSet<Geometry>();
/**
 * Closes each boot's top round the shin (#4277): the armour's own shin fills it, but the rider's is
 * slimmer. A dark collar just under the rim, of the paint of what is inside there. Once a file.
 */
export function closeTops(shell: Mesh): void {
	const geometry = shell.geometry!;
	if (collared.has(geometry)) return;
	collared.add(geometry);
	const [at, normal, by] = ['position', 'normal', 'matricesIndices'].map((kind) =>
		shell.getVerticesData(kind)!
	) as [FloatArray, FloatArray, FloatArray];
	const count = at.length / 3;
	const index = [...shell.getIndices()!];
	const added: { readonly from: number; readonly at: Vec3 }[] = [];
	// Which way round a face's corners go for the side its normals are on.
	const p = (v: number): Vec3 => ({ x: at[v * 3]!, y: at[v * 3 + 1]!, z: at[v * 3 + 2]! });
	const n = (v: number): Vec3 => ({
		x: normal[v * 3]!,
		y: normal[v * 3 + 1]!,
		z: normal[v * 3 + 2]!
	});
	let wound = 0;
	for (let i = 0; i < 300; i += 3) {
		const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!];
		wound += Math.sign(dot(cross(sub(p(b), p(a)), sub(p(c), p(a))), n(a)));
	}
	for (const side of ['L', 'R'] as const) {
		const bone = boneOf(shell, `foot_${side}`);
		const mine: {
			readonly v: number;
			readonly r: number;
			readonly a: number;
			readonly y: number;
		}[] = [];
		for (let v = 0; v < count; v++) {
			if (by[v * 4] !== bone) continue;
			const { x, y, z } = p(v);
			const [dx, dz] = [x - BOOT_TOP[side].x, z - BOOT_TOP[side].z];
			mine.push({ v, r: Math.hypot(dx, dz), a: Math.atan2(dx, dz), y });
		}
		// What is in the middle of it, and highest: the paint of its inside.
		const inmost = mine
			.filter((m) => m.r < COLLAR.least / 2 && n(m.v).y > 0.3)
			.sort((a, b) => b.y - a.y)[0]!;
		const ring = Array.from({ length: COLLAR.sides }, (_, k) => {
			const a = (2 * Math.PI * k) / COLLAR.sides;
			const wall = mine.filter(
				(m) =>
					m.r > COLLAR.least &&
					m.r < COLLAR.most &&
					Math.abs(Math.atan2(Math.sin(m.a - a), Math.cos(m.a - a))) <
						(1.3 * Math.PI) / COLLAR.sides
			);
			const top = Math.max(...wall.map((m) => m.y));
			const r = Math.min(...wall.filter((m) => m.y > top - COLLAR.rim).map((m) => m.r));
			return { a, r: r + COLLAR.into, y: top - COLLAR.under };
		});
		const first = count + added.length;
		const { x, z } = BOOT_TOP[side];
		const mid = ring.reduce((sum, c) => sum + c.y, 0) / ring.length;
		added.push({ from: inmost.v, at: { x, y: Math.max(mid, inmost.y) + 0.004, z } });
		for (const { a, r, y } of ring)
			added.push({ from: inmost.v, at: { x: x + Math.sin(a) * r, y, z: z + Math.cos(a) * r } });
		for (let k = 0; k < ring.length; k++) {
			const [b, c] = [first + 1 + k, first + 1 + ((k + 1) % ring.length)];
			// Seen from above, `a` goes from ahead to the left: up out of it.
			index.push(first, ...(wound > 0 ? [b, c] : [c, b]));
		}
	}
	// All read before any is written: a mesh with more corners reads past the end of what has fewer.
	const kinds = shell
		.getVerticesDataKinds()
		.map((kind) => ({ kind, data: shell.getVerticesData(kind, true, true)! }));
	for (const { kind, data } of kinds) {
		const size = data.length / count;
		const more = new Float32Array(data.length + added.length * size);
		more.set(data);
		added.forEach(({ from, at: to }, i) => {
			const own =
				kind === 'position'
					? [to.x, to.y, to.z]
					: kind === 'normal'
						? [0, 1, 0]
						: Array.from({ length: size }, (_, k) => data[from * size + k]!);
			more.set(own, data.length + i * size);
		});
		shell.setVerticesData(kind, more, false, size);
	}
	shell.setIndices(index, count + added.length);
}

/** Marks the boots on the armour's mesh as what the rider's smudges show on (./riderSmudges). */
export function smudgeBoots(shell: Mesh): void {
	const by = shell.getVerticesData('matricesIndices')!;
	const bones = (['L', 'R'] as const).map((side) => boneOf(shell, `foot_${side}`));
	const on = Float32Array.from({ length: by.length / 4 }, (_, v) =>
		bones.includes(by[v * 4]!) ? 1 : 0
	);
	shell.setVerticesData(SMUDGED_ATTR, on, false, 1);
}
