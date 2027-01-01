// The models "Model preview" (Experimental, #3246) can stand in the Earth town, and the
// check sheet (`npm run sheet -- <word>`, tools/shot/CLAUDE.md) can draw in every pose.
//
// To add one: a `<name>Preview.ts` beside its model, whose default export makes a
// `PreviewLoad` (./shockTrooperPreview is the pattern), and a line here. Its code and its
// file are fetched only by someone who picks it. The menu reads this list at boot, so
// nothing here may import Babylon other than as a type. Never a person who is not a
// player, nor a name of one (Decision 0023).
import { SEAT_COLOURS } from '../../core/livery/colours';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

/** One of a model: its feet on its root's own ground, its front +z. */
export interface PreviewBody {
	readonly root: TransformNode;
	readonly meshes: readonly AbstractMesh[];
	/** Holds it `k` (0 to 1) of the way through `act`; says where that has taken it: m ahead, radians to its left, and m off the ground if it flies. */
	pose(
		act: string,
		k: number
	): {
		readonly ahead: number;
		readonly turned: number;
		readonly up?: number;
	};
	dispose(): void;
}
export interface PreviewFile {
	/** Each act and how long it lasts (s), in the order the show plays them; one that never moves has one. */
	readonly acts: Readonly<Record<string, number>>;
	/** The poses on its check sheet: what to call each, its act, how far through it, and how far ahead (m) its middle has gone. */
	readonly poses: readonly (readonly [label: string, act: string, k: number, ahead?: number])[];
	/** How far from the start it stands, m, if the usual few steps are too near. */
	readonly ahead?: number;
	/** Another preview stood beside this one in the Earth town (not on the check sheet), for size (#3252). */
	readonly beside?: {
		readonly preview: PreviewLoad;
		readonly ahead: number;
		readonly right: number;
	};
	make(): PreviewBody;
	dispose(): void;
}
export type PreviewLoad = (scene: Scene) => Promise<PreviewFile>;

export interface Preview {
	/** Its word in the link: `?preview=<word>`. */
	readonly word: string;
	/** What the menu calls it. */
	readonly label: string;
	/** For captures by its URL word only: the menu does not offer it. */
	readonly unlisted?: true;
	readonly load: PreviewLoad;
}

/**
 * The white and red Veritechs (#4281), each as painted and in every seat's colour
 * (`vf1jfighter`, `vf1jfighterblue`). Unlisted: putting them in the game is #4282.
 */
const VF1J: readonly Preview[] = (['fighter', 'battloid'] as const).flatMap((shape) =>
	[undefined, ...SEAT_COLOURS].map((seat) => ({
		word: `vf1j${shape}${seat?.name ?? ''}`,
		label: `White jet fighter, ${shape}, ${seat?.name ?? 'as painted'}`,
		unlisted: true as const,
		load: async (scene: Scene) =>
			(await import('./vf1jPreview')).default(shape, seat?.hex ?? null)(scene)
	}))
);

export const PREVIEWS: readonly Preview[] = [
	{
		word: 'shocktrooper',
		label: 'Shock Trooper',
		load: async (scene) => (await import('./shockTrooperPreview')).default(true)(scene)
	},
	{
		word: 'trooper',
		label: 'Trooper (no guns)',
		load: async (scene) => (await import('./shockTrooperPreview')).default(false)(scene)
	},
	{
		word: 'cyclone',
		label: 'Cyclone in armour',
		load: async (scene) => (await import('./cyclonePreview')).default(scene)
	},
	{
		word: 'cyclonerider',
		label: 'Cyclone rider',
		load: async (scene) => (await import('./ridePreview')).default(scene)
	},
	{
		word: 'enforcer',
		label: 'Enforcer',
		load: async (scene) => (await import('./enforcerPreview')).default(scene)
	},
	{
		word: 'royal',
		label: 'Royal Command Battloid, purple',
		load: async (scene) => (await import('./royalPreview')).default('Sera')(scene)
	},
	{
		word: 'royalgreen',
		label: 'Royal Command Battloid, green',
		load: async (scene) => (await import('./royalPreview')).default('Corg')(scene)
	},
	{
		word: 'royalblack',
		label: 'Royal Command Battloid, black',
		load: async (scene) => (await import('./royalPreview')).default('Black')(scene)
	},
	{
		word: 'soldier',
		label: 'Invid Soldier',
		load: async (scene) => (await import('./soldierPreview')).default(scene)
	},
	{
		word: 'rand',
		label: 'Pale Cyclone armour',
		load: async (scene) => (await import('./randPreview')).default(scene)
	},
	{
		word: 'alpha',
		label: 'Alpha Fighter, red',
		load: async (scene) => (await import('./alphaVeritechPreview')).default('Red')(scene)
	},
	{
		word: 'alphablue',
		label: 'Alpha Fighter, blue',
		load: async (scene) => (await import('./alphaVeritechPreview')).default('Blue')(scene)
	},
	{
		word: 'alphagreen',
		label: 'Alpha Fighter, green',
		load: async (scene) => (await import('./alphaVeritechPreview')).default('Green')(scene)
	},
	{
		word: 'beta',
		label: 'Beta Fighter, blue',
		load: async (scene) => (await import('./betaPreview')).default('Blue')(scene)
	},
	{
		word: 'betared',
		label: 'Beta Fighter, red',
		load: async (scene) => (await import('./betaPreview')).default('Red')(scene)
	},
	{
		word: 'betagreen',
		label: 'Beta Fighter, green',
		load: async (scene) => (await import('./betaPreview')).default('Green')(scene)
	},
	...VF1J
];
