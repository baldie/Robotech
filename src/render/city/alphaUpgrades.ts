// What the Protoculture brought home buys the Alpha Fighter (#4368, core/earth/alphaPile), as
// it is seen on the jet in its fighter form: longer guns under its nose, missile pods on its
// wings, plates on its sides, a bigger set at the big level. #4363 carries them over to its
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
	tip: rgb('#e9e2cf')
} as const;

type Side = -1 | 1;
const SIDES: readonly Side[] = [-1, 1];

/** In the jet's own frame, as `ALPHA_BODY` is: right, up off its wheels' floor, and ahead of its middle (m). */
const SHAPES: Readonly<Record<AlphaPart, (g: Box, big: boolean) => void>> = {
	guns(box, big) {
		for (const s of SIDES) {
			const x = s * 0.62;
			// Under the nose, out past it: a pair of barrels, or two to a side in a heavy shroud.
			box([x, 1.02, 3.5], [big ? 0.24 : 0.16, big ? 0.2 : 0.14, big ? 1.15 : 0.8], LOOK.steel);
			for (const by of big ? [-0.11, 0.11] : [0]) {
				box([x + by, 1.02, big ? 5.45 : 4.9], [0.055, 0.055, big ? 0.9 : 0.7], LOOK.dark);
				box([x + by, 1.02, big ? 6.28 : 5.54], [0.085, 0.085, 0.12], LOOK.trim);
			}
		}
	},
	missiles(box, big) {
		for (const s of SIDES)
			for (const x of big ? [2.25, 3.15] : [2.7]) {
				// On top of each wing: a pod, its missiles' noses showing.
				box([s * x, 2.28, -3.1], [0.34, 0.26, big ? 1.25 : 0.95], LOOK.plate);
				box([s * x, 2.28, big ? -2.35 : -2.55], [0.36, 0.28, 0.1], LOOK.trim);
				const nose = big ? -1.8 : -2.1;
				for (const [dx, dy] of [
					[-0.16, 0.11],
					[0.16, 0.11],
					[-0.16, -0.11],
					[0.16, -0.11]
				] as const)
					box([s * x + dx, 2.28 + dy, nose], [0.08, 0.07, 0.14], LOOK.tip);
			}
	},
	shields(box, big) {
		for (const s of SIDES) {
			// Down its sides, proud of them.
			box([s * 1.86, 2.1, 0.2], [0.07, 0.48, 1.05], LOOK.plate);
			box([s * 1.95, 2.1, 0.2], [0.04, 0.1, 0.8], LOOK.trim);
			if (!big) continue;
			box([s * 0.86, 1.75, 2.65], [0.07, 0.36, 0.95], LOOK.plate);
			box([s * 0.95, 1.75, 2.65], [0.04, 0.08, 0.7], LOOK.trim);
			box([s * 1.05, 3.1, 0.1], [0.5, 0.07, 0.8], LOOK.plate);
			box([s * 1.05, 3.19, 0.1], [0.1, 0.04, 0.6], LOOK.trim);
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
