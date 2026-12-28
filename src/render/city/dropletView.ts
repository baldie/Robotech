// The loose beads of Protoculture about the Earth town (#3436): what a dead
// Invid leaves, and what of a canister did not fit. Small and soft, in the pink
// of the canister's band, and never as bright as a cell that calls (./cellView)
// or a torn Flower of Life: those mean trouble. No beam (#3185) and no mark on
// the radar. Two draw calls however many: the beads, and the light round them.
//
// Render only reads: where each lies, and what is on its way to the pilot, are
// the run's (core/earth/pickups).
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import { PICKUP, type Droplet, type Flying } from '../../core/earth/pickups';
import { shownAt } from '../../core/hand/hand';
import type { Vec3 } from '../../core/math';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { cityHaze } from './hazePlugin';
import { faceEye, softLight } from './softLight';

/** Metres. A bead is `size` across at the most one is worth, its light `light` out from its middle, and it bursts out over a hop `hop` high. A guess. */
export const DROPLET_LOOK = { size: 0.13, light: 0.2, hop: 0.7 } as const;
/** Further than this (m) from the player's eye one is not drawn: as a cell is (./cellView). */
const REACH = 90;
/** The most drawn at once, nearest first: the biggest wave down at once is 48. */
const SLOTS = 96;

/** One bead as it is drawn: its middle, and how big, 1 the biggest. */
export interface BeadShown extends Vec3 {
	readonly size: number;
}

/** The beads to draw at `clock`: those lying, but for the off-beats of their last seconds, and those on their way, `alpha` of the way through the step. */
export function beadsShown(
	droplets: readonly Droplet[] = [],
	flying: readonly Flying[] = [],
	clock: number,
	alpha: number
): BeadShown[] {
	const sized = (ticks: number) => Math.cbrt(Math.min(1, ticks / PICKUP.bead));
	const lying = droplets
		.filter((d) => shownAt(d, clock, true))
		.map(({ at, from, ticks, downAt }) => {
			const size = sized(ticks);
			const k = Math.min(1, Math.max(0, (clock - downAt) / PICKUP.popMs));
			const up = (DROPLET_LOOK.size * size) / 2 + 4 * DROPLET_LOOK.hop * k * (1 - k);
			return {
				x: from.x + (at.x - from.x) * k,
				y: from.y + (at.y - from.y) * k + up,
				z: from.z + (at.z - from.z) * k,
				size
			};
		});
	const coming = flying
		.filter((f) => f.downAt !== undefined)
		.map((f) => ({ ...flownTo(f, alpha), size: sized(f.ticks) }));
	return [...lying, ...coming];
}

/** Where one on its way is, `alpha` of the way from its last step to this one. */
export function flownTo({ before, at }: Pick<Flying, 'before' | 'at'>, alpha: number): Vec3 {
	const mid = (a: 'x' | 'y' | 'z') => before[a] + (at[a] - before[a]) * alpha;
	return { x: mid('x'), y: mid('y'), z: mid('z') };
}

export interface DropletView {
	frame(beads: readonly BeadShown[], eye: Vec3): void;
	dispose(): void;
}

export function createDropletView(scene: Scene): DropletView {
	const soft = cityHaze(new StandardMaterial('Droplets', scene));
	soft.diffuseColor = new Color3(0.4, 0.25, 0.32);
	soft.emissiveColor = new Color3(0.72, 0.36, 0.52);
	soft.specularColor = Color3.Black();
	const bead = CreateIcoSphere('Droplets', { radius: 0.5, subdivisions: 1 }, scene);
	bead.material = soft;
	const halo = softLight(scene, 'Droplets: light');
	for (const m of [bead, halo]) {
		m.renderingGroupId = WORLD_GROUP;
		m.isPickable = false;
		m.alwaysSelectAsActiveMesh = true;
		m.setEnabled(false);
	}
	noShadow([bead, halo], 'vfx');
	const slotted = (mesh: Mesh) => {
		const buffer = new Float32Array(SLOTS * 16);
		mesh.thinInstanceSetBuffer('matrix', buffer, 16, false);
		return { mesh, buffer };
	};
	const [beads, halos] = [slotted(bead), slotted(halo)];
	const at = new Vector3();
	const turn = new Quaternion();
	const size = new Vector3();
	const matrix = new Matrix();
	return {
		frame(all, eye) {
			if (!all.length && !bead.isEnabled(false)) return;
			const away = (b: Vec3) => Math.hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z);
			let shown = all.filter((b) => away(b) < REACH);
			if (shown.length > SLOTS) shown = shown.sort((a, b) => away(a) - away(b)).slice(0, SLOTS);
			shown.forEach((b, k) => {
				at.set(b.x, b.y, b.z);
				size.setAll(DROPLET_LOOK.size * b.size);
				turn.copyFromFloats(0, 0, 0, 1);
				Matrix.ComposeToRef(size, turn, at, matrix);
				matrix.copyToArray(beads.buffer, k * 16);
				size.setAll(DROPLET_LOOK.light * b.size);
				faceEye(at, eye, turn);
				Matrix.ComposeToRef(size, turn, at, matrix);
				matrix.copyToArray(halos.buffer, k * 16);
			});
			for (const { mesh } of [beads, halos]) {
				mesh.thinInstanceCount = shown.length;
				mesh.setEnabled(shown.length > 0);
				mesh.thinInstanceBufferUpdated('matrix');
			}
		},
		dispose() {
			bead.dispose(false, true);
			halo.dispose(false, true);
		}
	};
}
