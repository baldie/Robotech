// The Earth town's cells of Protoculture (#2897, #3244): BrunoJavierLorenzaLE3's
// drum canister (./canisterModel) at its own size, with a plain cylinder standing in
// until the file arrives. A loot beam stands over each one lying about (#3185, ./lootBeams).
//
// Render only reads: where each lies, and whether one is in the pilot's hand,
// are the run's (core/hand, core/earth/cells). Two draw calls however many.
//
// One cracked and thrown (#2900, core/earth/decoy) has its upper band bright and a
// soft pink light round it while it calls, and its band dark once it is spent:
// two draw calls more, and only while there is one. A pod off a Flower of Life
// (#3227) is a dull rose seed in a canister's place, bright while it calls.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Material } from '@babylonjs/core/Materials/material';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { KitCarrier } from '../../core/depot/carry';
import { CELLS } from '../../core/earth/cells';
import { callsFor, type ThrownCell } from '../../core/earth/decoy';
import { add, rotateVector, type Quat, type Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import {
	applyCanisterPart,
	canisterBandMaterial,
	canisterBodyMaterial,
	celCanister,
	loadCanister,
	type CanisterFile
} from './canisterModel';
import { FLOWER_LOOK, podShape } from './flowerShape';
import { cityHaze } from './hazePlugin';
import { faceEye, softLight } from './softLight';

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
	/** How it is turned altogether, in place of those: on a belt (#3436). */
	readonly turn?: Quat;
	/** Cracked (#2900): how brightly it calls, 1 to 0, spent. Absent: sealed. */
	readonly lit?: number;
	/** A pod off a Flower of Life (#3227), not a canister. */
	readonly pod?: boolean;
	/** Drawn at this multiple of its own size: a stolen canister in a thief's claws (#4369). */
	readonly scale?: number;
}

export interface CellView {
	/** Settles once the canister model has loaded (or fallen back to the stand-in). */
	readonly ready: Promise<void>;
	/** The cell in the fist (or at the side with no fist drawn), held round its middle. */
	carried(by: KitCarrier): CellShown;
	/** One thrown (#2900), `alpha` of the way from its last step to this one. */
	thrown(cell: ThrownCell, clock: number, alpha: number): CellShown;
	frame(cells: readonly CellShown[], eye: Vec3): void;
	dispose(): void;
}

/** Where the canisters clip on to a belt (#3436), from the hips: metres to the right, up, and ahead. A guess. */
const BELT_AT = [
	{ x: 0.19, y: -0.08, z: -0.1 },
	{ x: -0.19, y: -0.08, z: -0.1 },
	{ x: 0, y: -0.06, z: -0.19 }
] as const;

/** A wearer's hips in the scene, how they are turned, and how far armour round them pushes a belt out, 0 to 1. */
export interface Waist {
	readonly at: Vec3;
	readonly turn: Quat;
	readonly wide?: number;
}

/** So many ticks on a belt, as canisters on it (#3436): one part full is one. */
export function beltCells(ticks: number, { at: hips, turn, wide = 0 }: Waist): CellShown[] {
	const n = Math.min(BELT_AT.length, Math.ceil(ticks / CELLS.cell - 1e-6));
	const out = 1 + 0.6 * wide;
	return BELT_AT.slice(0, n).map(({ x, y, z }) => {
		const at = rotateVector(turn, { x: x * out, y, z: z * out });
		return { ...add(hips, at), yaw: 0, turn };
	});
}

type Drawn = { readonly mesh: Mesh; readonly buffer: Float32Array };

/** `file` is a test's; the game fetches the canister GLB on Earth. */
export function createCellView(
	scene: Scene,
	file: () => Promise<CanisterFile> = () => loadCanister(scene)
): CellView {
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
	const halo = softLight(scene, 'Cells: light');
	// A pod rests on its underside: the same seed twice, picked and calling.
	const seed = podShape();
	const seeds = (name: string, m: StandardMaterial) => {
		const mesh = new Mesh(name, scene);
		const data = new VertexData();
		data.positions = seed.positions.map((v, i) => (i % 3 === 1 ? v + FLOWER_LOOK.pod : v));
		data.normals = seed.normals;
		data.indices = seed.indices;
		data.applyToMesh(mesh);
		mesh.material = m;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.setEnabled(false);
		return mesh;
	};
	const rose = flat('Pod, picked', new Color3(0.62, 0.3, 0.4), new Color3(0.1, 0.04, 0.06));
	const pod = seeds('Pods', rose);
	const hotPod = seeds('Pods: calling', hot);
	castShadow(scene, [body, pod, hotPod]);
	noShadow([ring, bright, halo], 'vfx');
	const slotted = (mesh: Mesh): Drawn => {
		const buffer = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		return { mesh, buffer };
	};
	const [shells, bands, brights, halos] = [
		slotted(body),
		slotted(ring),
		slotted(bright),
		slotted(halo)
	];
	const [pods, hotPods] = [slotted(pod), slotted(hotPod)];
	let disposed = false;
	const loadedMats: Material[] = [];
	const ready = file().then(
		(canister) => {
			if (disposed) return;
			const bodyMat = canisterBodyMaterial(scene, canister.map, 'Cell canister');
			const bandMat = canisterBandMaterial(scene, canister.map, 'Cell canister band');
			loadedMats.push(bodyMat, bandMat);
			applyCanisterPart(body, canister.body);
			body.material = bodyMat;
			celCanister(body);
			applyCanisterPart(ring, canister.band);
			ring.material = bandMat;
			// Slightly puffed radially & vertically while calling so it reads from across a street.
			applyCanisterPart(bright, canister.band, {
				radial: 1.07,
				vertical: 1.45,
				yMid: canister.bandMidY
			});
		},
		(error: unknown) => {
			console.error('The canister could not load: its stand-in is drawn', error);
		}
	);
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
		size.setAll(c.scale ?? 1);
		if (c.turn) turn.copyFromFloats(c.turn.x, c.turn.y, c.turn.z, c.turn.w);
		else Quaternion.RotationYawPitchRollToRef(c.yaw, c.tip ?? 0, 0, turn);
	};
	return {
		ready,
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
			const as = (pod: boolean, is: (c: CellShown) => boolean) =>
				shown.filter((c) => !!c.pod === pod && is(c));
			const calls = (c: CellShown) => !!c.lit;
			put(
				shells,
				as(false, () => true),
				stood
			);
			// A spent one's band is out.
			put(
				bands,
				as(false, (c) => c.lit === undefined),
				stood
			);
			put(brights, as(false, calls), stood);
			put(
				pods,
				as(true, (c) => !c.lit),
				stood
			);
			put(hotPods, as(true, calls), stood);
			// The light faces the eye, and draws in as it fails.
			put(halos, lit, (c) => {
				at.set(c.x, c.y + bandAt, c.z);
				size.setAll(CELL_GLOW.reach * c.lit!);
				faceEye(at, eye, turn);
			});
		},
		dispose() {
			disposed = true;
			body.dispose();
			ring.dispose();
			shell.dispose();
			glow.dispose();
			for (const m of loadedMats) m.dispose();
			bright.dispose();
			halo.dispose(false, true);
			pod.dispose();
			hotPod.dispose();
			rose.dispose();
			hot.dispose();
		}
	};
}
