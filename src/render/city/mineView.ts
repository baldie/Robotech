// The Earth town's mines (#2901, #3823): David's taped bundle of sticks (./mineModel) at
// its own size, a plain block standing in until the file arrives. An armed one shows a
// small red light on its lamp seat, in a soft red glow that sets it off from the red
// sticks, so the pilot can find their own; it never gets smaller on screen than a point
// one can see.
//
// Render only reads: where each lies, whether one is in the pilot's hand and
// which are armed are the run's (core/hand, core/earth/mines). Three draw calls
// however many, one with none armed, none with none in reach.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Material } from '@babylonjs/core/Materials/material';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { KitCarrier } from '../../core/depot/carry';
import { MINE } from '../../core/earth/mines';
import { add, type Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { castShadow, noShadow } from '../shadowPolicy';
import { applyCanisterPart, canisterBodyMaterial, celCanister } from './canisterModel';
import { cityHaze } from './hazePlugin';
import { loadMine, MINE_GRIP, MINE_LAMP, type MineFile } from './mineModel';
import { faceEye, softLight } from './softLight';

/**
 * The light: its size (m), and the distance (m) past which it grows, to stay as big on
 * screen; its glow's reach round it (m), which grows from `spreads` m off, but slower, so
 * it marks one across a street and is no blot from the far end of town. A guess
 * (taste: colour-lighting), not yet seen by David.
 */
export const MINE_LIGHT = { size: 0.05, holds: 6, glow: 0.4, spreads: 4 } as const;
/** Further than this (m) none is drawn. */
const REACH = 120;
/** The most drawn at once, nearest first. */
const SLOTS = 16;
const FOOT: Vec3 = { x: 0, y: 0, z: 0 };

/** One mine: its foot. */
export interface MineShown extends Vec3 {
	readonly yaw: number;
	/** Planted and armed: its light is on. */
	readonly lit?: boolean;
}

/** A point of the mine's own frame, turned as it lies. */
const turned = (p: Vec3, yaw: number): Vec3 => ({
	x: p.x * Math.cos(yaw) + p.z * Math.sin(yaw),
	y: p.y,
	z: p.z * Math.cos(yaw) - p.x * Math.sin(yaw)
});

export interface MineView {
	/** Settles once the model is in, or has failed and left the stand-in. */
	readonly ready: Promise<void>;
	/** The mine hung by its loop from the fist, or at the side with no fist drawn: long the way the pilot faces, its keypad outward, or `turn` radians round from that. */
	carried(by: KitCarrier, turn?: number): MineShown;
	frame(mines: readonly MineShown[], eye: Vec3): void;
	dispose(): void;
}

/** `file` is a test's; the game fetches the model on Earth. */
export function createMineView(
	scene: Scene,
	file: () => Promise<MineFile> = () => loadMine(scene)
): MineView {
	const flat = (name: string, diffuse: Color3, emissive: Color3) => {
		const m = cityHaze(new StandardMaterial(name, scene));
		m.diffuseColor = diffuse;
		m.emissiveColor = emissive;
		m.specularColor = Color3.Black();
		return m;
	};
	const { across, tall } = MINE;
	const slotted = (mesh: Mesh, m: StandardMaterial) => {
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
	const red = flat('Mine light', Color3.Black(), new Color3(1, 0.42, 0.32));
	const body = slotted(
		CreateBox('Mines', { width: across, height: tall, depth: across }, scene),
		grey
	);
	body.mesh.bakeTransformIntoVertices(Matrix.Translation(0, tall / 2, 0));
	const light = slotted(CreateSphere('Mines: lights', { segments: 4 }, scene), red);
	castShadow(scene, [body.mesh]);
	const halo = softLight(scene, 'Mines: glow', true, new Color3(1, 0.1, 0.05));
	const glow = { mesh: halo, buffer: new Float32Array(SLOTS * 16) };
	halo.thinInstanceSetBuffer('matrix', glow.buffer, 16, false);
	noShadow([light.mesh, halo], 'vfx');

	let disposed = false;
	let paint: Material | null = null;
	const ready = file().then(
		(mine) => {
			if (disposed) return;
			applyCanisterPart(body.mesh, mine.body);
			body.mesh.material = paint = canisterBodyMaterial(scene, mine.map, 'Mine');
			celCanister(body.mesh);
		},
		(error: unknown) => console.error('The mine could not load: its stand-in is drawn', error)
	);

	const at = new Vector3();
	const turn = new Quaternion();
	const size = new Vector3();
	const matrix = new Matrix();
	const put = (
		{ mesh, buffer }: typeof body,
		shown: readonly MineShown[],
		from: Vec3,
		scaleOf: (m: MineShown) => number,
		faces?: Vec3
	) => {
		if (!shown.length && !mesh.isEnabled(false)) return;
		shown.forEach((m, k) => {
			const p = add(m, turned(from, m.yaw));
			at.set(p.x, p.y, p.z);
			if (faces) faceEye(p, faces, turn);
			else Quaternion.RotationYawPitchRollToRef(m.yaw, 0, 0, turn);
			Matrix.ComposeToRef(size.setAll(scaleOf(m)), turn, at, matrix);
			matrix.copyToArray(buffer, k * 16);
		});
		mesh.thinInstanceCount = shown.length;
		mesh.setEnabled(shown.length > 0);
		mesh.thinInstanceBufferUpdated('matrix');
	};
	return {
		ready,
		carried({ x, y, z, facing, grip }, turn = 0) {
			const hand = grip ?? {
				x: x + Math.cos(facing) * 0.34,
				y: y + 0.8,
				z: z - Math.sin(facing) * 0.34
			};
			const yaw = facing - Math.PI / 2 + turn;
			const loop = turned(MINE_GRIP, yaw);
			return { x: hand.x - loop.x, y: Math.max(y, hand.y - loop.y), z: hand.z - loop.z, yaw };
		},
		frame(mines, eye) {
			const away = (m: MineShown) => Math.hypot(m.x - eye.x, m.y - eye.y, m.z - eye.z);
			let shown = mines.filter((m) => away(m) < REACH);
			if (shown.length > SLOTS) shown = shown.sort((a, b) => away(a) - away(b)).slice(0, SLOTS);
			put(body, shown, FOOT, () => 1);
			const lit = shown.filter((m) => m.lit);
			const held = (m: MineShown) => Math.max(1, away(m) / MINE_LIGHT.holds);
			put(light, lit, MINE_LAMP, (m) => MINE_LIGHT.size * held(m));
			put(
				glow,
				lit,
				MINE_LAMP,
				(m) => MINE_LIGHT.glow * Math.sqrt(Math.max(1, away(m) / MINE_LIGHT.spreads)),
				eye
			);
		},
		dispose() {
			disposed = true;
			paint?.dispose();
			body.mesh.dispose();
			light.mesh.dispose();
			halo.dispose(false, true);
			grey.dispose();
			red.dispose();
		}
	};
}
