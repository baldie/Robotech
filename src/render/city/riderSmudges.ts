import type { Material } from '@babylonjs/core/Materials/material';

/** How much of each kind of mark shows: 0 none .. 1 all there is. */
export interface Smudges {
	readonly brown: number;
	readonly red: number;
}

export const CLEAN: Smudges = { brown: 0, red: 0 };

export function smudgesAt(harm: number, armoured = 0): Smudges {
	void harm;
	void armoured;
	return CLEAN;
}

/** What `material` is wearing: null for one that takes no smudges. */
export function smudgesOn(material: Material | null): Smudges | null {
	void material;
	return null;
}
