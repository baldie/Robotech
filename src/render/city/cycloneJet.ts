// The thrusters on the Cyclone's back in armour (#3299): two short flames down and a
// little behind it for as long as core says they burn (`Armour.burnMs`), in the
// afterburners' own quads (render/exhaust). Dark, they draw nothing.
//
// That they are on its back is David's; no source says where. Where on it, their
// size and colour are guesses (taste:colour-lighting), not yet seen by him.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { pair, unit } from '../../core/exhaust/nozzles';
import { BURNER, type CraftPlume } from '../../core/exhaust/plume';
import { createExhaust } from '../exhaust';
import { noShadow } from '../shadowPolicy';

/** Where they are, from between its soles (m: out to each side, up, and behind), and an exit's radius. */
export const JET = { out: 0.2, up: 1.35, behind: 0.42, radius: 0.085 } as const;
const PLUME: CraftPlume = {
	core: [1, 0.97, 0.9],
	edge: [1, 0.55, 0.16],
	diamond: [1, 0.85, 0.55],
	diamonds: 3,
	length: 17,
	width: 1.7
};
/** Long enough (ms) for a plume to be all it is told to be: the look eases it (./cycloneArmour). */
const AT_ONCE = 1e4;

export interface CycloneJet {
	readonly mesh: AbstractMesh;
	/** How hard they burn, 0 to 1. */
	frame(burn: number): void;
	dispose(): void;
}

export function createCycloneJet(scene: Scene, root: TransformNode): CycloneJet {
	const down = unit(0, -1, -0.3);
	const { out, up, behind, radius } = JET;
	const nozzles = pair(out, up, -behind, down, radius, 'main');
	const { mesh, drive } = createExhaust(scene, BURNER).craft('Cyclone', root, nozzles, PLUME);
	noShadow([mesh], 'vfx');
	mesh.setEnabled(false);
	return {
		mesh,
		frame(burn) {
			const lit = burn > 0.01;
			if (mesh.isEnabled(false) !== lit) mesh.setEnabled(lit);
			if (lit) drive(burn, AT_ONCE);
		},
		dispose: () => mesh.dispose(false, true)
	};
}
