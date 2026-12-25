// The player's craft, as the city's shadow pass finds it (#334). scene.ts says
// which meshes are the craft each time it fits one (the first, then Guardian's
// variant on the way in); the city's shadow rig (city/shadowRig.ts, another
// chunk) reads them back. A plain registry, so the two never import each other.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

interface Entry {
	meshes: readonly AbstractMesh[];
	root: TransformNode | null;
	/** Counts up each time the craft is replaced, so a reader knows to look again. */
	version: number;
}

const craft = new WeakMap<Scene, Entry>();

/** The meshes that are the player's craft now (and its pivot, when hung on one), replacing whatever was. */
export function setCraftMeshes(
	scene: Scene,
	meshes: readonly AbstractMesh[],
	root: TransformNode | null = null
): void {
	const entry = craft.get(scene);
	if (entry) {
		entry.meshes = meshes;
		entry.root = root;
		entry.version++;
	} else craft.set(scene, { meshes, root, version: 1 });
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

/** The car the pilot drives, as the city's shadow pass finds it (#2766). */
export interface CarCaster {
	/** Its parts, each at its own world matrix: drawn by the shadow pass alone. */
	readonly meshes: readonly AbstractMesh[];
	/** The middle of the car (m), and the radius of the ball round it that holds it all. */
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly radius: number;
	/**
	 * The Cyclone (#2910), whose meshes are skinned and draw for the camera too:
	 * its pilot on foot beside it shares its map, `pose` counts up as it turns its
	 * bars, and the cascades leave out `coarse`, which casts there for it.
	 */
	readonly bike?: { readonly pose: number; readonly coarse: readonly AbstractMesh[] };
}

const driven = new WeakMap<Scene, CarCaster>();

/** The car the pilot sits in (driveView.ts, each frame), or null once out of it. */
export function setCarCaster(scene: Scene, car: CarCaster | null): void {
	if (car) driven.set(scene, car);
	else driven.delete(scene);
}

export function carCaster(scene: Scene): CarCaster | null {
	return driven.get(scene) ?? null;
}

/** One enemy's meshes, as the city's shadow pass finds them (#1131). */
export interface FoeCaster {
	/** Its meshes still in the scene: a disposed one leaves at once. */
	readonly meshes: Set<AbstractMesh>;
}

const foes = new WeakMap<Scene, Set<FoeCaster>>();

/**
 * Every enemy that casts in this scene (#1131): the foe views register each
 * model they load or copy (mission.ts `foeMeshes`), and a mesh leaves when it
 * is disposed, an enemy when its last mesh is. The city's shadow rig reads
 * them back (city/shadowRig.ts, city/foeCasters.ts); the sun's cascades take
 * them through `lighting.shade` beside this.
 */
export function foeCasters(scene: Scene): ReadonlySet<FoeCaster> {
	let set = foes.get(scene);
	if (!set) foes.set(scene, (set = new Set()));
	return set;
}

/** Registers one enemy's meshes as a caster until they are disposed. */
export function addFoeCaster(scene: Scene, meshes: readonly AbstractMesh[]): FoeCaster {
	const set = foeCasters(scene) as Set<FoeCaster>;
	const foe: FoeCaster = { meshes: new Set() };
	for (const mesh of meshes) {
		if (mesh.isDisposed()) continue;
		foe.meshes.add(mesh);
		mesh.onDisposeObservable.addOnce(() => {
			foe.meshes.delete(mesh);
			if (!foe.meshes.size) set.delete(foe);
		});
	}
	if (foe.meshes.size) set.add(foe);
	return foe;
}

/**
 * Another player's body, as the city's shadow pass finds it (#1645): the
 * multiplayer tracer's Veritech or pilot copies (render/mp). Apart from the
 * local pilot's one slot, so a copy coming or going never touches it.
 */
export interface RemoteCaster {
	/** Its meshes still in the scene. */
	readonly meshes: Set<AbstractMesh>;
	/** More meshes for it: a pilot's once its model is in. */
	add(meshes: readonly AbstractMesh[]): void;
	/**
	 * Where a remote pilot on foot stands and how it is posed (#2344), for
	 * the pilot's own fine map (city/pilotGroup.ts) beside the local pilot:
	 * null for a Veritech, or a pilot not shown.
	 */
	readonly pilot: PilotCaster | null;
	/** Sets `pilot`: the remote pilot view, each time it is shown or hidden. */
	place(pilot: PilotCaster | null): void;
	/** Takes it out of the pass: the copy is gone. */
	remove(): void;
}

const remotes = new WeakMap<Scene, Set<RemoteCaster>>();

/**
 * Every remote body that casts in this scene (#1645). The city's shadow rig
 * gathers them with the foes (city/foeCasters.ts); the sun's cascades take a
 * remote Veritech through `lighting.shade` (render/mp/remoteCraft castingCopy).
 */
export function remoteCasters(scene: Scene): ReadonlySet<RemoteCaster> {
	let set = remotes.get(scene);
	if (!set) remotes.set(scene, (set = new Set()));
	return set;
}

/**
 * Registers a remote body's meshes as a caster until it is removed (#1645).
 * Unlike a foe it stays registered with no meshes: a pilot's come in later.
 * A disposed mesh leaves at once.
 */
export function addRemoteCaster(scene: Scene, meshes: readonly AbstractMesh[] = []): RemoteCaster {
	const set = remoteCasters(scene) as Set<RemoteCaster>;
	const caster: RemoteCaster = {
		meshes: new Set(),
		pilot: null,
		place(pilot) {
			(caster as { pilot: PilotCaster | null }).pilot = pilot;
		},
		add(more) {
			for (const mesh of more) {
				if (mesh.isDisposed() || caster.meshes.has(mesh)) continue;
				caster.meshes.add(mesh);
				mesh.onDisposeObservable.addOnce(() => caster.meshes.delete(mesh));
			}
		},
		remove() {
			set.delete(caster);
			caster.meshes.clear();
			caster.place(null);
		}
	};
	caster.add(meshes);
	set.add(caster);
	return caster;
}

const focuses = new WeakMap<
	Scene,
	{ readonly x: number; readonly y: number; readonly z: number }
>();

/**
 * What a cutscene frames (#1244), for the city's shadow maps to centre on:
 * a raid's wave lands 300 m and more from the player, past the squares that
 * follow the craft, so the foes coming down cast nothing. main.ts sets the
 * cut camera's target each frame one draws, and null once none does, when
 * the squares follow the craft again.
 */
export function setShadowFocus(
	scene: Scene,
	at: { readonly x: number; readonly y: number; readonly z: number } | null
): void {
	if (at) focuses.set(scene, at);
	else focuses.delete(scene);
}

export function shadowFocus(
	scene: Scene
): { readonly x: number; readonly y: number; readonly z: number } | null {
	return focuses.get(scene) ?? null;
}

const players = new WeakMap<
	Scene,
	{ readonly x: number; readonly y: number; readonly z: number }
>();

/**
 * Where the player is while out of the machine (#1512): the pilot on foot, at
 * a car's wheel or aboard the tram, for the city's shadow maps to centre on.
 * The machine stays parked where it was left, so a pilot who walks a street
 * or two off left every shadow behind with it: the intruders, the cars, the
 * trees and the buildings round them cast nothing. main.ts sets it each frame
 * the pilot is out, and null once they are back in the machine.
 */
export function setPlayerFocus(
	scene: Scene,
	at: { readonly x: number; readonly y: number; readonly z: number } | null
): void {
	if (at) players.set(scene, at);
	else players.delete(scene);
}

export function playerFocus(
	scene: Scene
): { readonly x: number; readonly y: number; readonly z: number } | null {
	return players.get(scene) ?? null;
}
