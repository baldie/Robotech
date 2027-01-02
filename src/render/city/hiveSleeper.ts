// A Shock Trooper asleep in its pod (#4502): the game's own model, held as it sleeps and
// then kept still, so that a wall of them is one draw. How one wakes is told from the same
// pose (`wakes`). The model itself is untouched. taste:silhouettes: a guess, not yet seen by David.
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { PODS } from '../../core/earth/hivePods';
import { clamp, mix, smooth, type BodyMove, type FootPlace } from './jointedMoves';
import { createTrooperLegs } from './shockTrooperLegs';
import { createTrooperModel } from './shockTrooperModel';
import { strike, type ArmPose, type TrooperPose } from './shockTrooperMoves';
import type { Scene } from '@babylonjs/core/scene';

/** Hung in on itself: its head down, its claws shut and drawn up before it, its knees bent, its eye out. */
const TUCKED: ArmPose = { arm: [0.27, 0, -0.15], fore: [0.11, 0.22, -0.11], claws: 0.4 };
export const ASLEEP: TrooperPose = {
	ahead: 0,
	turned: 0,
	body: { up: -0.79, pitch: 0.32 },
	feet: { L: { up: 0.51, z: -0.46, hang: 0.1 }, R: { up: 0.5, z: -0.53, hang: 0.1 } },
	arms: { L: TUCKED, R: TUCKED },
	guns: -0.13,
	look: 0,
	eye: 0,
	muzzles: 0
};

const numbers = <T extends object>(a: T, b: T, k: number): T => {
	const out: Record<string, number> = {};
	for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
		out[key] = mix(
			(a as Record<string, number>)[key] ?? 0,
			(b as Record<string, number>)[key] ?? 0,
			k
		);
	return out as T;
};
const turned = (a: ArmPose['arm'], b: ArmPose['arm'], k: number): ArmPose['arm'] => [
	mix(a[0], b[0], k),
	mix(a[1], b[1], k),
	mix(a[2], b[2], k)
];
const armed = (a: ArmPose, b: ArmPose, k: number): ArmPose => ({
	arm: turned(a.arm, b.arm, k),
	fore: turned(a.fore, b.fore, k),
	claws: mix(a.claws, b.claws, k)
});

/** One `ms` after its pod broke, on its way from asleep to `up`, as it holds itself in a fight. */
export function wakes(ms: number, up: TrooperPose): TrooperPose {
	const k = smooth(clamp(ms / (PODS.wakeMs * 2)));
	if (k === 1) return up;
	const [a, b] = [ASLEEP, up];
	return {
		...up,
		body: numbers<BodyMove>(a.body, b.body, k),
		feet: {
			L: numbers<FootPlace>(a.feet.L, b.feet.L, k),
			R: numbers<FootPlace>(a.feet.R, b.feet.R, k)
		},
		arms: { L: armed(a.arms.L, b.arms.L, k), R: armed(a.arms.R, b.arms.R, k) },
		guns: mix(a.guns, b.guns, k),
		look: mix(a.look, b.look, k),
		// Its eye comes on first.
		eye: mix(a.eye, b.eye, clamp(ms / PODS.wakeMs))
	};
}

export interface Sleeper {
	readonly positions: number[];
	readonly normals: number[];
	readonly uvs: number[];
	readonly colors: number[];
	/** The model's own paint. */
	readonly paint: Material;
	/** With the model it was taken from. */
	dispose(): void;
}

/** What shows of one from before its pod, feet at the ground and facing +z: nothing further back than `back` (m), nor that looks only into the wall. */
export function sleeperShape(
	scene: Scene,
	file: AssetContainer,
	back: number,
	pose = ASLEEP
): Sleeper {
	const model = createTrooperModel(scene, file, true);
	strike(model, pose, createTrooperLegs(model));
	model.root.computeWorldMatrix(true);
	for (const n of model.root.getChildTransformNodes(false)) n.computeWorldMatrix(true);
	const [positions, normals, uvs, colors]: [number[], number[], number[], number[]] = [
		[],
		[],
		[],
		[]
	];
	let paint: Material | null = null;
	const [p, n] = [new Vector3(), new Vector3()];
	for (const mesh of model.meshes) {
		// Its guns are out.
		if (mesh.name.endsWith('muzzles')) continue;
		if (mesh.name.endsWith('shell')) paint = mesh.material;
		// Its eye is out.
		const shade = mesh.name.endsWith('eye') ? 0.2 : 1;
		mesh.skeleton?.prepare(true);
		const at = mesh.getPositionData(true, false)!;
		const by = mesh.getNormalsData(true, false)!;
		const uv = mesh.getVerticesData(VertexBuffer.UVKind)!;
		const world = mesh.computeWorldMatrix(true);
		const indices = mesh.getIndices()!;
		for (let i = 0; i < indices.length; i += 3) {
			const corners = [0, 1, 2].map((k) => {
				const v = indices[i + k]!;
				Vector3.TransformCoordinatesFromFloatsToRef(
					at[v * 3]!,
					at[v * 3 + 1]!,
					at[v * 3 + 2]!,
					world,
					p
				);
				Vector3.TransformNormalFromFloatsToRef(
					by[v * 3]!,
					by[v * 3 + 1]!,
					by[v * 3 + 2]!,
					world,
					n
				);
				n.normalize();
				return [p.x, p.y, p.z, n.x, n.y, n.z, uv[v * 2]!, uv[v * 2 + 1]!] as const;
			});
			if (corners.every((c) => c[2] < back) || corners.every((c) => c[5] < -0.45)) continue;
			for (const c of corners) {
				positions.push(c[0], c[1], Math.max(back, c[2]));
				normals.push(c[3], c[4], c[5]);
				uvs.push(c[6], c[7]);
				colors.push(shade, shade, shade, 1);
			}
		}
	}
	for (const m of model.meshes) m.setEnabled(false);
	model.root.setEnabled(false);
	return { positions, normals, uvs, colors, paint: paint!, dispose: () => model.dispose() };
}
