// The Earth town's cells of Protoculture (#2897): a small dull cylinder with
// one faint glowing band, plain on purpose and at its own size. A loot beam
// stands over each one lying about (#3185, ./lootBeams).
//
// Render only reads: where each lies, and whether one is in the pilot's hand,
// are the run's (core/hand, core/earth/cells). Two draw calls however many.
//
// One cracked and thrown (#2900, core/earth/decoy) has its band bright and a
// soft pink light round it while it calls, and its band dark once it is spent:
// two draw calls more, and only while there is one. A pod off a Flower of Life
// (#3227) is drawn in a canister's place, dull rose, lit only while it calls.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { KitCarrier } from '../../core/depot/carry';
import { callsFor, type ThrownCell } from '../../core/earth/decoy';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { FLOWER_LOOK, podShape } from './flowerShape';
import { cityHaze } from './hazePlugin';
import { faceEye, haloOf } from './softLight';

/** Metres. A cell's real size is not settled (#2746 "Not verified"): about 4 inches by 6. */
export const CELL_SIZE = { across: 0.1, tall: 0.155, band: 0.02, bandAt: 0.105 } as const;
/** Further than this (m) one is under a pixel or two: not drawn. */
const REACH = 90;
/** A cracked one's light: how far it reaches round it (m); it fails over its last `failsMs`. Thrown, a cell turns `tumble` radians a second. A guess. */
export const CELL_GLOW = { reach: 0.9, failsMs: 1500, tumble: 9 } as const;
/** The most drawn at once, nearest first. */
const SLOTS = 32;

/** One cell: its foot, upright. */
export interface CellShown extends Vec3 {
	readonly yaw: number;
	/** End over end, in the air (radians). */
	readonly tip?: number;
	/** Cracked (#2900): how brightly it calls, 1 to 0, spent. Absent: sealed. */
	readonly lit?: number;
	/** A pod off a Flower of Life (#3227), not a canister. */
	readonly pod?: boolean;
}

export interface CellView {
	/** The cell in the fist (or at the side with no fist drawn), held round its middle. */
	carried(by: KitCarrier): CellShown;
	/** One thrown (#2900), `alpha` of the way from its last step to this one. */
	thrown(cell: ThrownCell, clock: number, alpha: number): CellShown;
	frame(cells: readonly CellShown[], eye: Vec3): void;
	dispose(): void;
}

type Drawn = { readonly mesh: Mesh; readonly buffer: Float32Array };

export function createCellView(scene: Scene): CellView {
	const flat = (name: string, diffuse: Color3, emissive: Color3) => {
		const m = cityHaze(new StandardMaterial(name, scene));
		m.diffuseColor = diffuse;
		m.emissiveColor = emissive;
		m.specularColor = Color3.Black();
		return m;
	};
	const { across, tall, band, bandAt } = CELL_SIZE;
	const part = (
		name: string,
		height: number,
		diameter: number,
		up: number,
		m: StandardMaterial
	) => {
		const mesh: Mesh = CreateCylinder(name, { height, diameter, tessellation: 12 }, scene);
		mesh.bakeTransformIntoVertices(Matrix.Translation(0, up, 0));
		mesh.material = m;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.setEnabled(false);
		return mesh;
	};
	const shell = flat('Cell', new Color3(0.36, 0.37, 0.36), Color3.Black());
	const glow = flat('Cell band', new Color3(0.4, 0.25, 0.32), new Color3(0.5, 0.26, 0.38));
	const body = part('Cells', tall, across, tall / 2, shell);
	const ring = part('Cells: bands', band, across * 1.04, bandAt, glow);
	const hot = flat('Cell band, cracked', Color3.Black(), new Color3(1, 0.5, 0.78));
	const bright = part('Cells: cracked bands', band * 1.6, across * 1.12, bandAt, hot);
	const { halo, soft } = haloOf(scene, 'Cells: light');
	// A pod (#3227), resting on its underside, and the same one hot while it calls.
	const seed = podShape();
	const podMesh = (name: string, m: StandardMaterial) => {
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = seed.positions.map((v, i) => (i % 3 === 1 ? v + FLOWER_LOOK.pod : v));
		data.indices = seed.indices;
		data.normals = [];
		VertexData.ComputeNormals(data.positions, data.indices, data.normals);
		data.applyToMesh(mesh);
		mesh.material = m;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.setEnabled(false);
		return mesh;
	};
	const rose = flat('Pod, picked', new Color3(0.62, 0.3, 0.4), new Color3(0.1, 0.04, 0.06));
	const pod = podMesh('Pods', rose);
	const hotPod = podMesh('Pods: calling', hot);
	castShadow(scene, [body, pod, hotPod]);
	noShadow([ring, bright, halo], 'vfx');
	const [shells, bands, brights, halos, pods, hotPods] = [
		body,
		ring,
		bright,
		halo,
		pod,
		hotPod
	].map((mesh) => {
		const buffer = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		return { mesh, buffer };
	}) as [Drawn, Drawn, Drawn, Drawn, Drawn, Drawn];
	const at = new Vector3();
	const turn = new Quaternion();
	const matrix = new Matrix();
	const size = new Vector3();
	const put = (
		{ mesh, buffer }: Drawn,
		shown: readonly CellShown[],
		place: (c: CellShown) => void
	) => {
		if (!shown.length && !mesh.isEnabled(false)) return;
		shown.forEach((c, k) => {
			place(c);
			Matrix.ComposeToRef(size, turn, at, matrix);
			matrix.copyToArray(buffer, k * 16);
		});
		mesh.thinInstanceCount = shown.length;
		mesh.setEnabled(shown.length > 0);
		mesh.thinInstanceBufferUpdated('matrix');
	};
	const stood = (c: CellShown) => {
		at.set(c.x, c.y, c.z);
		size.setAll(1);
		Quaternion.RotationYawPitchRollToRef(c.yaw, c.tip ?? 0, 0, turn);
	};
	return {
		carried({ x, y, z, facing, grip }) {
			const hand = grip ?? {
				x: x + Math.cos(facing) * 0.34,
				y: y + 0.8,
				z: z - Math.sin(facing) * 0.34
			};
			return { x: hand.x, y: Math.max(y, hand.y - tall / 2), z: hand.z, yaw: facing };
		},
		thrown(cell, clock, alpha) {
			const { at: to, before: from, yaw, crackedAt } = cell;
			const between = (a: 'x' | 'y' | 'z') => from[a] + (to[a] - from[a]) * alpha;
			const left = crackedAt === undefined ? 0 : callsFor(cell) - (clock - crackedAt);
			return {
				x: between('x'),
				y: between('y'),
				z: between('z'),
				yaw,
				...(cell.pod ? { pod: true } : {}),
				...(cell.v ? { tip: ((clock - cell.thrownAt) / 1000) * CELL_GLOW.tumble } : {}),
				...(crackedAt === undefined
					? {}
					: { lit: Math.max(0, Math.min(1, left / CELL_GLOW.failsMs)) })
			};
		},
		frame(cells, eye) {
			const away = (c: CellShown) => Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
			let shown = cells.filter((c) => away(c) < REACH);
			if (shown.length > SLOTS) shown = shown.sort((a, b) => away(a) - away(b)).slice(0, SLOTS);
			const lit = shown.filter((c) => c.lit);
			const cans = shown.filter((c) => !c.pod);
			const seeds = shown.filter((c) => c.pod);
			put(shells, cans, stood);
			put(
				pods,
				seeds.filter((c) => !c.lit),
				stood
			);
			put(
				hotPods,
				seeds.filter((c) => c.lit),
				stood
			);
			// A spent one's band is out.
			put(
				bands,
				cans.filter((c) => c.lit === undefined),
				stood
			);
			put(
				brights,
				cans.filter((c) => c.lit),
				stood
			);
			// The light faces the eye, and draws in as it fails.
			put(halos, lit, (c) => {
				at.set(c.x, c.y + bandAt, c.z);
				size.setAll(CELL_GLOW.reach * c.lit!);
				faceEye(at, eye, turn);
			});
		},
		dispose() {
			body.dispose();
			ring.dispose();
			shell.dispose();
			glow.dispose();
			bright.dispose();
			halo.dispose();
			pod.dispose();
			hotPod.dispose();
			rose.dispose();
			hot.dispose();
			soft.dispose();
		}
	};
}
