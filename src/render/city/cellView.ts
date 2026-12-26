// The Earth town's cells of Protoculture (#2897): a small dull cylinder with
// one faint glowing band, plain on purpose and at its own size. A loot beam
// stands over each one lying about (#3185, ./lootBeams).
//
// Render only reads: where each lies, and whether one is in the pilot's hand,
// are the run's (core/hand, core/earth/cells). Two draw calls however many.
//
// One cracked and thrown (#2900, core/earth/decoy) has its band bright and a
// soft pink light round it while it calls, and its band dark once it is spent:
// two draw calls more, and only while there is one.
import { Constants } from '@babylonjs/core/Engines/constants';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { KitCarrier } from '../../core/depot/carry';
import { DECOY, type ThrownCell } from '../../core/earth/decoy';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';

/** Metres. A cell's real size is not settled (#2746 "Not verified"): about 4 inches by 6. */
export const CELL_SIZE = { across: 0.1, tall: 0.155, band: 0.02, bandAt: 0.105 } as const;
/** Further than this (m) one is under a pixel or two: not drawn. */
const REACH = 90;
/** A cracked one's light: how far it reaches round it (m), and how strong it is at its middle; it fails over its last `failsMs`. Thrown, a cell turns `tumble` radians a second. A guess. */
export const CELL_GLOW = { reach: 0.9, strength: 0.75, failsMs: 1500, tumble: 9 } as const;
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

/** The light round a cracked cell: a disc a metre across either way, strong in the middle and gone at its edge, added on. */
function haloOf(scene: Scene): { halo: Mesh; soft: StandardMaterial } {
	const RINGS = 6;
	const SIDES = 20;
	const positions = [0, 0, 0];
	const colors = [1, 1, 1, CELL_GLOW.strength];
	const indices: number[] = [];
	for (let r = 1; r <= RINGS; r++)
		for (let k = 0; k < SIDES; k++) {
			const a = (k / SIDES) * 2 * Math.PI;
			positions.push((Math.cos(a) * r) / RINGS, (Math.sin(a) * r) / RINGS, 0);
			colors.push(1, 1, 1, CELL_GLOW.strength * (1 - r / RINGS) ** 2);
			const here = 1 + (r - 1) * SIDES + k;
			const next = 1 + (r - 1) * SIDES + ((k + 1) % SIDES);
			if (r === 1) indices.push(0, here, next);
			else indices.push(here - SIDES, here, next, here - SIDES, next, next - SIDES);
		}
	const halo = new Mesh('Cells: light', scene);
	const data = new VertexData();
	Object.assign(data, { positions, colors, indices });
	data.applyToMesh(halo);
	halo.hasVertexAlpha = true;
	halo.renderingGroupId = WORLD_GROUP;
	halo.isPickable = false;
	halo.alwaysSelectAsActiveMesh = true;
	halo.setEnabled(false);
	const soft = new StandardMaterial('Cell light', scene);
	soft.diffuseColor = Color3.Black();
	soft.specularColor = Color3.Black();
	soft.emissiveColor = new Color3(1, 0.45, 0.72);
	soft.disableLighting = true;
	soft.backFaceCulling = false;
	soft.disableDepthWrite = true;
	soft.alphaMode = Constants.ALPHA_ADD;
	halo.material = soft;
	return { halo, soft };
}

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
	const { halo, soft } = haloOf(scene);
	castShadow(scene, [body]);
	noShadow([ring, bright, halo], 'vfx');
	const [shells, bands, brights, halos] = [body, ring, bright, halo].map((mesh) => {
		const buffer = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		return { mesh, buffer };
	}) as [Drawn, Drawn, Drawn, Drawn];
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
			const left = crackedAt === undefined ? 0 : DECOY.callMs - (clock - crackedAt);
			return {
				x: between('x'),
				y: between('y'),
				z: between('z'),
				yaw,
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
			put(shells, shown, stood);
			// A spent one's band is out.
			put(
				bands,
				shown.filter((c) => c.lit === undefined),
				stood
			);
			put(brights, lit, stood);
			// The light faces the eye, and draws in as it fails.
			put(halos, lit, (c) => {
				at.set(c.x, c.y + bandAt, c.z);
				size.setAll(CELL_GLOW.reach * c.lit!);
				const flatOff = Math.hypot(eye.x - at.x, eye.z - at.z);
				Quaternion.RotationYawPitchRollToRef(
					Math.atan2(at.x - eye.x, at.z - eye.z),
					Math.atan2(eye.y - at.y, flatOff),
					0,
					turn
				);
			});
		},
		dispose() {
			body.dispose();
			ring.dispose();
			shell.dispose();
			glow.dispose();
			bright.dispose();
			halo.dispose();
			hot.dispose();
			soft.dispose();
		}
	};
}
