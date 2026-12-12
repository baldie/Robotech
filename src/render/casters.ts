// The player's craft, as the city's shadow pass finds it (#334). scene.ts says
// which meshes are the craft each time it fits one (the first, then Guardian's
// variant on the way in); the city's shadow rig (city/shadowRig.ts, another
// chunk) reads them back. A plain registry, so the two never import each other.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

interface Entry {
	meshes: readonly AbstractMesh[];
	/** Counts up each time the craft is replaced, so a reader knows to look again. */
	version: number;
}

const craft = new WeakMap<Scene, Entry>();

/** The meshes that are the player's craft now, replacing whatever was. */
export function setCraftMeshes(scene: Scene, meshes: readonly AbstractMesh[]): void {
	const entry = craft.get(scene);
	if (entry) {
		entry.meshes = meshes;
		entry.version++;
	} else craft.set(scene, { meshes, version: 1 });
}

export function craftMeshes(scene: Scene): Readonly<Entry> | undefined {
	return craft.get(scene);
}

const hidden = new WeakMap<Scene, Set<AbstractMesh>>();

/**
 * Meshes only a shadow pass draws (#795, lighting/standIn.ts): no camera draws
 * them (their layer mask), and the canopy's background pass, which takes every
 * mesh, leaves them out (canopy.ts).
 */
export function shadowOnly(scene: Scene): Set<AbstractMesh> {
	let set = hidden.get(scene);
	if (!set) hidden.set(scene, (set = new Set()));
	return set;
}

const seen = new WeakMap<Scene, Set<AbstractMesh>>();

/**
 * The craft's snapshot meshes (#795, craftSnapshot.ts): they draw for its
 * parts in every pass that minds the cameras' layer mask, the canopy's
 * background among them, so its fighter-only look takes them too (canopy.ts).
 */
export function craftStandIns(scene: Scene): Set<AbstractMesh> {
	let set = seen.get(scene);
	if (!set) seen.set(scene, (set = new Set()));
	return set;
}

/** The pilot on foot, as the city's shadow pass finds it (#935). */
export interface PilotCaster {
	/** The pilot's skinned meshes: none until the model is in. */
	readonly meshes: readonly AbstractMesh[];
	/** Where the feet are (m). */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Counts up each time the pose changes, so a reader knows its shadow moved. */
	readonly pose: number;
}

const pilots = new WeakMap<Scene, PilotCaster>();

/**
 * The pilot on foot casts (pilotView.ts, as it is shown), or nobody does
 * (null: in the Veritech, put away, or `?pilotshadow=off`).
 */
export function setPilotCaster(scene: Scene, pilot: PilotCaster | null): void {
	if (pilot) pilots.set(scene, pilot);
	else pilots.delete(scene);
}

export function pilotCaster(scene: Scene): PilotCaster | null {
	return pilots.get(scene) ?? null;
}
