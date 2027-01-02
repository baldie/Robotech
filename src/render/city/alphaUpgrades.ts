// What the Protoculture brought home buys the Alpha Fighter (#4368, core/earth/alphaPile), as
// it is seen on the jet in its fighter form: longer guns under its nose, missile pods under
// its wings, plates on its back and its cockpit, a bigger set at the big level. #4363 carries them over to its
// other forms. Every shape and colour is a guess (taste:silhouettes), not yet seen by David.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ALPHA_PARTS, type AlphaLevels, type AlphaPart } from '../../core/earth/alphaPile';
import { rgb, type RGB } from './geometry';
import { geometry, type Geometry } from './supplyView';

const LOOK = {
	steel: rgb('#5d646b'),
	dark: rgb('#2f3338'),
	plate: rgb('#d9dccf'),
	trim: rgb('#c9713a'),
	/** Its missiles' noses, as in the air (#4532, ../missiles). */
	nose: rgb('#f0140f')
} as const;

type Side = -1 | 1;
const SIDES: readonly Side[] = [-1, 1];

/**
 * In the jet's own frame, as `ALPHA_BODY` is: right, up off its wheels' floor, and ahead of its
 * middle (m). Laid to the model's own skin (./alphaModel), which is slimmer than what is solid of
 * it: the nacelles' undersides at 1.05, the wings' from 1.7 at the root to 1.5, the packs' sides at 1.18.
 */
const SHAPES: Readonly<Record<AlphaPart, (box: Box, big: boolean) => void>> = {
	guns(box, big) {
		for (const s of SIDES) {
			// Slung under each engine, reaching out under the nose: one barrel, or two in a heavy shroud.
			const x = s * 0.95;
			const [wide, tall] = big ? [0.24, 0.19] : [0.14, 0.14];
			box([x, 1.07 - tall, 0.1], [wide, tall, big ? 1.1 : 0.85], LOOK.steel);
			for (const by of big ? [-0.11, 0.11] : [0]) {
				const y = 1.07 - tall;
				const muzzle = big ? 3 : 2.1;
				box([x + by, y, (1 + muzzle) / 2], [0.05, 0.05, (muzzle - 1) / 2], LOOK.dark);
				box([x + by, y, muzzle], [0.08, 0.08, 0.16], LOOK.trim);
			}
		}
	},
	missiles(box, big) {
		for (const s of SIDES)
			for (const [x, under] of big
				? ([
						[2.08, 1.67],
						[2.82, 1.57]
					] as const)
				: ([[2.45, 1.62]] as const)) {
				// Under each wing: a pod, its missiles' noses showing.
				const [y, long] = [under - 0.21, big ? 1 : 0.75];
				box([s * x, y, -2.5], [0.27, 0.2, long], LOOK.plate);
				box([s * x, y, -2.5 + long * 0.6], [0.31, 0.24, 0.08], LOOK.trim);
				for (const [dx, dy] of [
					[-0.13, 0.09],
					[0.13, 0.09],
					[-0.13, -0.09],
					[0.13, -0.09]
				] as const)
					box([s * x + dx, y + dy, -2.5 + long], [0.07, 0.06, 0.13], LOOK.nose);
			}
	},
	shields(box, big) {
		for (const s of SIDES) {
			// Down the sides of the packs on its back, and either side of the cockpit.
			box([s * 1.23, 2.46, -2.4], [0.07, 0.38, 0.95], LOOK.plate);
			box([s * 1.31, 2.46, -2.4], [0.025, 0.09, 0.75], LOOK.trim);
			box([s * 0.8, 2.22, 0.25], [0.3, 0.05, 0.7], LOOK.plate);
			if (!big) continue;
			box([s * 0.59, 2.45, 0.3], [0.05, 0.2, 0.85], LOOK.plate);
			box([s * 0.66, 2.47, 0.3], [0.025, 0.06, 0.65], LOOK.trim);
			box([s * 1.45, 1.42, -0.65], [0.09, 0.24, 0.7], LOOK.plate);
			box([s * 1.56, 1.42, -0.65], [0.025, 0.07, 0.5], LOOK.trim);
			box([s * 0.79, 2.55, -1.2], [0.36, 0.3, 0.07], LOOK.plate);
		}
	}
};
type Box = (
	at: readonly [number, number, number],
	half: readonly [number, number, number],
	color: RGB
) => void;

export interface AlphaUpgrades {
	readonly meshes: readonly Mesh[];
	/** As `levels` has them, or none of them with the jet not to be seen. */
	show(levels: AlphaLevels | undefined, seen: boolean): void;
}

/** `make` draws a shape, hung on the jet. */
export function createAlphaUpgrades(make: (name: string, g: Geometry) => Mesh): AlphaUpgrades {
	const sets = ALPHA_PARTS.map((part) => ({
		part,
		by: [false, true].map((big) => {
			const g = geometry();
			SHAPES[part]((at, half, color) => g.box(at, half, color), big);
			const mesh = make(`Hangar: Alpha ${part} ${big ? 2 : 1}`, g);
			mesh.setEnabled(false);
			return mesh;
		})
	}));
	return {
		meshes: sets.flatMap((s) => s.by),
		show(levels, seen) {
			for (const { part, by } of sets)
				by.forEach((m, k) => {
					const on = seen && (levels?.[part] ?? 0) === k + 1;
					if (m.isEnabled(false) !== on) m.setEnabled(on);
				});
		}
	};
}
