// The Protoculture brought home to the Alpha Fighter's hangar (#4368, core/earth/alphaPile):
// a workbench inside the doorway and the canisters stacked on it, as many as are stored, so
// how well off you are is seen from the door. Render only reads the run. Two draws however
// many, and the bench's. How it is stacked is a guess (taste:silhouettes), not yet seen by David.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math';
import type { Material } from '@babylonjs/core/Materials/material';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import { HANGAR_BENCH, type HangarPlace } from '../../core/earth/alphaHangar';
import { spotFrom } from '../../core/earth/garage';
import type { Vec3 } from '../../core/math';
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
import { CELL_SIZE } from './cellView';
import { rgb, type RGB } from './geometry';

/** Drawn this much over their own size, to be read from the doorway; so many side by side, so high, and so deep. */
export const PILE = { size: 1.5, across: 9, high: 4, deep: 4 } as const;
const MOST = PILE.across * PILE.high * PILE.deep;

const WOOD = rgb('#8a6c48');
const LEG = rgb('#4d4943');

/** The bench, as boxes of the hangar's own frame: a top, a shelf and four legs. */
export function benchBoxes(
	box: (
		right: readonly [number, number],
		up: readonly [number, number],
		out: readonly [number, number],
		color: RGB
	) => void
): void {
	const { right, up, out } = HANGAR_BENCH;
	box(right, [up[1] - 0.09, up[1]], out, WOOD);
	box([right[0] + 0.1, right[1] - 0.1], [0.26, 0.31], [out[0] + 0.1, out[1] - 0.1], WOOD);
	for (const r of [right[0] + 0.02, right[1] - 0.12])
		for (const o of [out[0] + 0.02, out[1] - 0.12])
			box([r, r + 0.1], [0.045, up[1] - 0.09], [o, o + 0.1], LEG);
}

/** Where the `k`th canister's foot is on the bench: along its front edge first, then up, then back. */
export function pileSpot(at: HangarPlace, k: number): Vec3 {
	const { right, up, out } = HANGAR_BENCH;
	const wide = (right[1] - right[0]) / PILE.across;
	const row = Math.floor(k / PILE.across);
	const [high, back] = [row % PILE.high, Math.floor(row / PILE.high)];
	// Against the doorway's side of the bench, which is where they are seen from.
	const { x, z } = spotFrom(
		at,
		right[1] - ((k % PILE.across) + 0.5) * wide,
		out[1] - 0.14 - back * wide
	);
	return { x, y: up[1] + high * CELL_SIZE.tall * PILE.size, z };
}

export interface HangarPile {
	/** `cans` stacked, or none drawn. */
	show(cans: number): void;
	/** Asks for the canister's model, once. */
	load(): void;
	dispose(): void;
}

/** `file` is a test's; the game fetches the canister GLB once somebody is near. */
export function createHangarPile(
	scene: Scene,
	at: HangarPlace,
	file: () => Promise<CanisterFile> = () => loadCanister(scene)
): HangarPile {
	const made: { body: Mesh; band: Mesh; mats: Material[] }[] = [];
	let asked = false;
	let disposed = false;
	let want = 0;
	let shown = -1;
	const draw = () => {
		const pile = made[0];
		if (!pile || want === shown) return;
		shown = want;
		const n = Math.min(MOST, want);
		for (const m of [pile.body, pile.band]) {
			m.thinInstanceCount = n;
			m.setEnabled(n > 0);
		}
	};
	const build = (canister: CanisterFile) => {
		const buffer = new Float32Array(MOST * 16);
		const size = new Vector3(PILE.size, PILE.size, PILE.size);
		for (let k = 0; k < MOST; k++) {
			const { x, y, z } = pileSpot(at, k);
			// Each set down its own way round.
			const turn = Quaternion.RotationYawPitchRoll(k * 2.4, 0, 0);
			Matrix.Compose(size, turn, new Vector3(x, y, z)).copyToArray(buffer, k * 16);
		}
		const part = (name: string, shape: CanisterFile['body'], mat: Material) => {
			const m = new Mesh(name, scene);
			applyCanisterPart(m, shape);
			m.material = mat;
			m.renderingGroupId = WORLD_GROUP;
			m.isPickable = false;
			m.alwaysSelectAsActiveMesh = true;
			m.thinInstanceSetBuffer('matrix', buffer, 16, true);
			m.setEnabled(false);
			return m;
		};
		const mats = [
			canisterBodyMaterial(scene, canister.map, 'Hangar: canister'),
			canisterBandMaterial(scene, canister.map, 'Hangar: canister band')
		] as const;
		const body = part('Hangar: pile', canister.body, mats[0]);
		const band = part('Hangar: pile bands', canister.band, mats[1]);
		celCanister(body);
		castShadow(scene, [body]);
		noShadow([band], 'vfx');
		made.push({ body, band, mats: [...mats] });
		draw();
	};
	return {
		show(cans) {
			want = cans;
			draw();
		},
		load() {
			if (asked) return;
			asked = true;
			file()
				.then((canister) => {
					if (!disposed) build(canister);
				})
				.catch((error: unknown) =>
					console.error('The canisters in the hangar could not be loaded', error)
				);
		},
		dispose() {
			disposed = true;
			for (const { body, band, mats } of made) {
				body.dispose();
				band.dispose();
				for (const m of mats) m.dispose();
			}
		}
	};
}
