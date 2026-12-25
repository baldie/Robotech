// The Earth town's cells of Protoculture (#2897): a small dull cylinder with
// one faint glowing band, plain on purpose and at its own size. No beam stands
// over one: the pilot spots it, or their radar does.
//
// Render only reads: where each lies, and whether one is in the pilot's hand,
// are the run's (core/hand, core/earth/cells). Two draw calls however many.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { KitCarrier } from '../../core/depot/carry';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';

/** Metres. A cell's real size is not settled (#2746 "Not verified"): about 4 inches by 6. */
export const CELL_SIZE = { across: 0.1, tall: 0.155, band: 0.02, bandAt: 0.105 } as const;
/** Further than this (m) one is under a pixel or two: not drawn. */
const REACH = 90;
/** The most drawn at once, nearest first. */
const SLOTS = 32;

/** One cell: its foot, upright. */
export interface CellShown extends Vec3 {
	readonly yaw: number;
}

export interface CellView {
	/** The cell in the fist (or at the side with no fist drawn), held round its middle. */
	carried(by: KitCarrier): CellShown;
	frame(cells: readonly CellShown[], eye: Vec3): void;
	dispose(): void;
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
	castShadow(scene, [body]);
	const buffers = [body, ring].map((mesh) => {
		const buffer = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		return { mesh, buffer };
	});
	const at = new Vector3();
	const turn = new Quaternion();
	const matrix = new Matrix();
	const one = Vector3.One();
	return {
		carried({ x, y, z, facing, grip }) {
			const hand = grip ?? {
				x: x + Math.cos(facing) * 0.34,
				y: y + 0.8,
				z: z - Math.sin(facing) * 0.34
			};
			return { x: hand.x, y: Math.max(y, hand.y - tall / 2), z: hand.z, yaw: facing };
		},
		frame(cells, eye) {
			const away = (c: CellShown) => Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
			let shown = cells.filter((c) => away(c) < REACH);
			if (shown.length > SLOTS) shown = shown.sort((a, b) => away(a) - away(b)).slice(0, SLOTS);
			shown.forEach((c, k) => {
				at.set(c.x, c.y, c.z);
				Quaternion.RotationYawPitchRollToRef(c.yaw, 0, 0, turn);
				Matrix.ComposeToRef(one, turn, at, matrix);
				for (const { buffer } of buffers) matrix.copyToArray(buffer, k * 16);
			});
			for (const { mesh } of buffers) {
				if (!shown.length && !mesh.isEnabled(false)) continue;
				mesh.thinInstanceCount = shown.length;
				mesh.setEnabled(shown.length > 0);
				mesh.thinInstanceBufferUpdated('matrix');
			}
		},
		dispose() {
			body.dispose();
			ring.dispose();
			shell.dispose();
			glow.dispose();
		}
	};
}
