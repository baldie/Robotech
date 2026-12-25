// The Earth town's mines (#2901): a stand-in, one plain block in one flat colour
// at its own size. Its look gets no verdict, so it has none. An armed one shows a
// small light, so the pilot can find their own; it never gets smaller on screen
// than a point one can see.
//
// Render only reads: where each lies, whether one is in the pilot's hand and
// which are armed are the run's (core/hand, core/earth/mines). Two draw calls
// however many, none with none in reach.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { KitCarrier } from '../../core/depot/carry';
import { MINE } from '../../core/earth/mines';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';

/** The light: its size (m), and the distance (m) past which it grows, to stay as big on screen. */
export const MINE_LIGHT = { size: 0.05, holds: 9 } as const;
/** Further than this (m) none is drawn. */
const REACH = 120;
/** The most drawn at once, nearest first. */
const SLOTS = 16;

/** One mine: its foot. */
export interface MineShown extends Vec3 {
	readonly yaw: number;
	/** Planted and armed: its light is on. */
	readonly lit?: boolean;
}

export interface MineView {
	/** The mine in the fist, or at the side with no fist drawn. */
	carried(by: KitCarrier): MineShown;
	frame(mines: readonly MineShown[], eye: Vec3): void;
	dispose(): void;
}

export function createMineView(scene: Scene): MineView {
	const flat = (name: string, diffuse: Color3, emissive: Color3) => {
		const m = cityHaze(new StandardMaterial(name, scene));
		m.diffuseColor = diffuse;
		m.emissiveColor = emissive;
		m.specularColor = Color3.Black();
		return m;
	};
	const { across, tall } = MINE;
	const block = (name: string, x: number, y: number, m: StandardMaterial) => {
		const mesh: Mesh = CreateBox(name, { width: x, height: y, depth: x }, scene);
		mesh.bakeTransformIntoVertices(Matrix.Translation(0, y / 2, 0));
		mesh.material = m;
		mesh.renderingGroupId = WORLD_GROUP;
		mesh.isPickable = false;
		mesh.alwaysSelectAsActiveMesh = true;
		mesh.setEnabled(false);
		const buffer = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		return { mesh, buffer };
	};
	const grey = flat('Mine stand-in', new Color3(0.3, 0.31, 0.3), Color3.Black());
	const red = flat('Mine light', Color3.Black(), new Color3(1, 0.16, 0.1));
	const body = block('Mines', across, tall, grey);
	const light = block('Mines: lights', 1, 1, red);
	castShadow(scene, [body.mesh]);
	noShadow([light.mesh], 'vfx');

	const at = new Vector3();
	const turn = new Quaternion();
	const size = new Vector3();
	const matrix = new Matrix();
	const put = (
		{ mesh, buffer }: typeof body,
		shown: readonly MineShown[],
		up: number,
		scaleOf: (m: MineShown) => number
	) => {
		if (!shown.length && !mesh.isEnabled(false)) return;
		shown.forEach((m, k) => {
			at.set(m.x, m.y + up, m.z);
			Quaternion.RotationYawPitchRollToRef(m.yaw, 0, 0, turn);
			Matrix.ComposeToRef(size.setAll(scaleOf(m)), turn, at, matrix);
			matrix.copyToArray(buffer, k * 16);
		});
		mesh.thinInstanceCount = shown.length;
		mesh.setEnabled(shown.length > 0);
		mesh.thinInstanceBufferUpdated('matrix');
	};
	return {
		carried({ x, y, z, facing, grip }) {
			const hand = grip ?? {
				x: x + Math.cos(facing) * 0.34,
				y: y + 0.8,
				z: z - Math.sin(facing) * 0.34
			};
			return { x: hand.x, y: Math.max(y, hand.y - tall), z: hand.z, yaw: facing };
		},
		frame(mines, eye) {
			const away = (m: MineShown) => Math.hypot(m.x - eye.x, m.y - eye.y, m.z - eye.z);
			let shown = mines.filter((m) => away(m) < REACH);
			if (shown.length > SLOTS) shown = shown.sort((a, b) => away(a) - away(b)).slice(0, SLOTS);
			put(body, shown, 0, () => 1);
			put(
				light,
				shown.filter((m) => m.lit),
				tall,
				(m) => MINE_LIGHT.size * Math.max(1, away(m) / MINE_LIGHT.holds)
			);
		},
		dispose() {
			body.mesh.dispose();
			light.mesh.dispose();
			grey.dispose();
			red.dispose();
		}
	};
}
