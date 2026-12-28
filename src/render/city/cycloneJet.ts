// The thrusters on the Cyclone's back in armour: two short flames down and a little
// behind it. White-gold in a jump (#3299), for as long as core says they burn
// (`Armour.burnMs`); blue while it glides at a sprint (#3393, `Armour.hover`). Both are
// the afterburners' own quads (render/exhaust) in one draw. Dark, they draw nothing.
//
// That they are on its back, and blue in a glide, is David's; no source says where. Where
// on it, their size and exact colours are guesses (taste:colour-lighting), not yet seen by him.
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { pair, unit, type Nozzle } from '../../core/exhaust/nozzles';
import { BURNER, type CraftPlume } from '../../core/exhaust/plume';
import type { Vec3 } from '../../core/math';
import { createExhaust } from '../exhaust';
import { noShadow } from '../shadowPolicy';

/** Where they are stood up, from between its soles (m: out to each side, up, and behind), an exit's radius, and the part of its back they are on. */
export const JET = { out: 0.2, up: 1.35, behind: 0.42, radius: 0.085, on: 'Part.tapa008' } as const;
/** ...and on the armour it changes into (#3428): under the engines beside its wheels, `behind` from the middle of its hips. */
export const PACK_JET = { out: 0.2, up: 1.2, behind: 0.42, radius: 0.085, on: 'pack' } as const;
export type JetPlace = Readonly<Record<'out' | 'up' | 'behind' | 'radius', number>>;
/** The glide's are the plume's `foot` colours: the exhaust drives those apart from the rest. */
const PLUME: CraftPlume = {
	core: [1, 0.97, 0.9],
	edge: [1, 0.55, 0.16],
	diamond: [1, 0.85, 0.55],
	diamonds: 3,
	length: 17,
	width: 1.7,
	footLength: 13,
	foot: { core: [0.8, 0.94, 1], edge: [0.08, 0.38, 1], diamond: [0.5, 0.8, 1] }
};
/** Long enough (ms) for a plume to be all it is told to be: the look eases it (./cycloneArmour). */
const AT_ONCE = 1e4;

export interface CycloneJet {
	readonly mesh: AbstractMesh;
	/** How hard they burn in a jump, and in a glide, 0 to 1. */
	frame(burn: number, glide: number): void;
	dispose(): void;
}

/** `nozzles`, measured from `root`, as `on` has them where it is now. */
function carried(nozzles: readonly Nozzle[], root: TransformNode, on: TransformNode): Nozzle[] {
	// Every node over it first: it was only now posed.
	const over: TransformNode[] = [];
	for (let n: typeof on | null = on; n; n = n.parent as typeof on | null) over.push(n);
	for (const n of over.reverse()) n.computeWorldMatrix(true);
	const to = root.computeWorldMatrix(true).multiply(Matrix.Invert(on.getWorldMatrix()));
	const plain = ({ x, y, z }: Vector3): Vec3 => ({ x, y, z });
	return nozzles.map(({ position: p, direction: d, ...rest }) => ({
		...rest,
		position: plain(Vector3.TransformCoordinates(new Vector3(p.x, p.y, p.z), to)),
		direction: plain(Vector3.TransformNormal(new Vector3(d.x, d.y, d.z), to).normalize())
	}));
}

/** On the Cyclone stood at `root`; they go with `on`, a part of its back, from where it is as this is called. */
export function createCycloneJet(
	scene: Scene,
	root: TransformNode,
	on: TransformNode = root,
	{ out, up, behind, radius }: JetPlace = JET
): CycloneJet {
	const down = unit(0, -1, -0.3);
	const nozzles = (['main', 'foot'] as const).flatMap((g) =>
		pair(out, up, -behind, down, radius, g)
	);
	const burner = createExhaust(scene, BURNER).craft(
		'Cyclone',
		on,
		carried(nozzles, root, on),
		PLUME
	);
	const { mesh } = burner;
	noShadow([mesh], 'vfx');
	mesh.setEnabled(false);
	return {
		mesh,
		frame(burn, glide) {
			const lit = burn > 0.01 || glide > 0.01;
			if (mesh.isEnabled(false) !== lit) mesh.setEnabled(lit);
			if (!lit) return;
			burner.drive(burn, AT_ONCE);
			burner.driveFeet(glide, AT_ONCE);
		},
		dispose: () => mesh.dispose(false, true)
	};
}
