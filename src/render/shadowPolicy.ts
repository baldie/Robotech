// Everything casts a shadow by default (#1650). David, 2026-12-16: "it should
// be built in to pretty much everything that isn't glass. for example if a
// beacon is deployed it should cast a shadow."
//
// Three shadow systems draw casters: the sun's cascades on the carrier and in
// space (`lighting.shade`), the city's rig (city/shadowRig.ts: building hulls,
// props by kit, and the registries in casters.ts: craft, pilot, foes, remote
// bodies), and the hangar's flat baked shadows. A view that draws a standing,
// opaque thing hands it to one of them, or says why not with `noShadow` and a
// reason from SHADOW_OPT_OUTS. `auditShadows` names every mesh that does
// neither; the `shadows` check (tools/shot/shadows.ts) runs it over shot
// moments of the built game in CI, so the next uncast thing fails there.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Node } from '@babylonjs/core/node';
import type { Scene } from '@babylonjs/core/scene';
import { craftMeshes, foeCasters, pilotCaster, remoteCasters, shadowOnly } from './casters';

/** Why a standing thing casts nothing: the only reasons there are. */
export const SHADOW_OPT_OUTS = [
	/** See-through: panes, canopies, visors. */
	'glass',
	/** Smoke, flashes, tracers, beams, decals, holes, cracks. */
	'vfx',
	/** HUD in the world: markers, rings, labels, prompts. */
	'ui',
	/** The floor or street a shadow falls on. */
	'ground',
	/** Backdrops, the sky, far scenery. */
	'sky',
	/** Seen only indoors, where the sun never reaches. */
	'interior-only',
	/** Draws nothing: stands only to have its shader compiled (render/warmShader). */
	'unseen',
	/** Too dear to cast, with the measured cost in its note. */
	'perf'
] as const;
export type ShadowOptOut = (typeof SHADOW_OPT_OUTS)[number];

const optOuts = new WeakMap<Node, { reason: ShadowOptOut; note?: string }>();
const casts = new WeakSet<Node>();

/** These cast nothing, for this reason (and, for `perf`, the cost measured). */
export function noShadow(nodes: Iterable<Node>, reason: ShadowOptOut, note?: string): void {
	if (reason === 'perf' && !note) throw new Error('A perf opt-out names its measured cost (#1650)');
	for (const node of nodes) optOuts.set(node, note ? { reason, note } : { reason });
}

/** They cast again: the opt-out `noShadow` gave them is lifted (the pilot out of the car). */
export function castsAgain(nodes: Iterable<Node>): void {
	for (const node of nodes) optOuts.delete(node);
}

/** The reason a mesh, or a node over it, casts nothing; undefined if it gave none. */
export function shadowOptOut(node: Node): { reason: ShadowOptOut; note?: string } | undefined {
	for (let n: Node | null = node; n; n = n.parent) {
		const out = optOuts.get(n);
		if (out) return out;
	}
	return undefined;
}

/**
 * These cast, by a path the audit cannot see for itself: a building drawn by
 * its hull, a kit item by its thin-instanced stand-in, a model by its baked
 * flat shadow.
 */
export function casting(nodes: Iterable<Node>): void {
	for (const node of nodes) casts.add(node);
}

const world = new WeakMap<Scene, Set<AbstractMesh>>();
interface Sun {
	readonly shade: (meshes: readonly AbstractMesh[]) => void;
	readonly unshade: ((meshes: readonly AbstractMesh[]) => void) | undefined;
	/** What the sun holds now, so the city rig can take it back. */
	readonly holds: Set<AbstractMesh>;
}
const suns = new WeakMap<Scene, Sun>();
/** Scenes whose city rig casts the world casters, so the sun must not (review of #1663). */
const rigged = new WeakSet<Scene>();

/**
 * The one way in for anything else that stands in the world (#1650): these
 * meshes cast in the shadow system the scene runs, the city's rig (gathered
 * each frame within its budget, city/shadowRig.ts) while one runs, else the
 * sun's cascades (`lighting.shade`, through `setSunCasting`). A disposed mesh
 * leaves at once.
 */
export function castShadow(scene: Scene, meshes: readonly AbstractMesh[]): void {
	const set = worldSet(scene);
	const fresh: AbstractMesh[] = [];
	for (const mesh of meshes) {
		if (mesh.isDisposed() || set.has(mesh)) continue;
		set.add(mesh);
		casts.add(mesh);
		// Its bounds follow it (#1854): the rig picks world casters by them, and a
		// tram car (toMesh leaves every city mesh unsynced) kept the bounds of where
		// it was first drawn, its shadow gone once that spot left the cascade.
		mesh.doNotSyncBoundingInfo = false;
		fresh.push(mesh);
		mesh.onDisposeObservable.addOnce(() => {
			set.delete(mesh);
			suns.get(scene)?.holds.delete(mesh);
		});
	}
	toSun(scene, fresh);
}

function toSun(scene: Scene, meshes: readonly AbstractMesh[]): void {
	const sun = suns.get(scene);
	if (!sun || rigged.has(scene)) return;
	const fresh = meshes.filter((m) => !sun.holds.has(m) && !m.isDisposed());
	if (!fresh.length) return;
	for (const m of fresh) sun.holds.add(m);
	sun.shade(fresh);
}

function worldSet(scene: Scene): Set<AbstractMesh> {
	let set = world.get(scene);
	if (!set) world.set(scene, (set = new Set()));
	return set;
}

/** Everything `castShadow` registered in this scene, for the city's rig to gather. */
export function worldCasters(scene: Scene): ReadonlySet<AbstractMesh> {
	return worldSet(scene);
}

/**
 * The sun's cascades take what `castShadow` registers, before and after this
 * (scene.ts), whenever no city rig runs; `unshade` takes them back out when
 * one starts.
 */
export function setSunCasting(
	scene: Scene,
	shade: (meshes: readonly AbstractMesh[]) => void,
	unshade?: (meshes: readonly AbstractMesh[]) => void
): void {
	suns.set(scene, { shade, unshade, holds: new Set() });
	toSun(scene, [...worldSet(scene)]);
}

/**
 * The city's rig casts the world casters from now until the returned release
 * (review of #1663): the sun gives back what it took and takes nothing more,
 * so these meshes are not drawn twice, and their receiver boxes no longer
 * wake sun cascades `cullUnsampledCascades` would skip. On release the sun
 * takes them all again.
 */
export function cityRigCasts(scene: Scene): () => void {
	rigged.add(scene);
	const sun = suns.get(scene);
	if (sun?.holds.size) {
		const held = [...sun.holds];
		sun.holds.clear();
		sun.unshade?.(held);
	}
	let released = false;
	return () => {
		if (released) return;
		released = true;
		rigged.delete(scene);
		toSun(scene, [...worldSet(scene)]);
	};
}

/** The view a mesh came from, by its name: before the colon, else its first word. */
export function shadowViewOf(name: string): string {
	const colon = name.indexOf(':');
	if (colon > 0) return name.slice(0, colon).trim();
	return name.split(' ')[0] ?? name;
}

export interface ShadowFinding {
	readonly mesh: string;
	readonly view: string;
}

/** Shadow-only stand-ins (city rig, #795): no camera's mask matches them. */
const CAMERA_MASK = 0x0fffffff;
/** A mesh whose top is under this (m above `ground`) stands on nothing. */
const STANDS = 0.15;
/** A mesh flatter than this (m) on the y axis lies flat and throws no shadow to speak of. */
const FLAT = 0.02;

function registered(scene: Scene): Set<AbstractMesh> {
	const set = new Set<AbstractMesh>();
	for (const m of craftMeshes(scene)?.meshes ?? []) set.add(m);
	for (const m of pilotCaster(scene)?.meshes ?? []) set.add(m);
	for (const foe of foeCasters(scene)) for (const m of foe.meshes) set.add(m);
	for (const body of remoteCasters(scene)) for (const m of body.meshes) set.add(m);
	for (const light of scene.lights) {
		const gen = light.getShadowGenerator?.();
		const map = gen?.getShadowMap();
		for (const m of map?.renderList ?? []) set.add(m);
	}
	return set;
}

function castsNow(mesh: AbstractMesh, known: Set<AbstractMesh>): boolean {
	for (let n: Node | null = mesh; n; n = n.parent) {
		if (casts.has(n) || known.has(n as AbstractMesh)) return true;
	}
	const source = (mesh as { sourceMesh?: AbstractMesh }).sourceMesh;
	return !!source && (casts.has(source) || known.has(source));
}

function draws(mesh: AbstractMesh, hidden: Set<AbstractMesh>): boolean {
	if (!mesh.isEnabled() || !mesh.isVisible || mesh.visibility <= 0) return false;
	if (!(mesh.layerMask & CAMERA_MASK) || hidden.has(mesh)) return false;
	if (mesh.getTotalVertices() <= 0 && !(mesh as { sourceMesh?: unknown }).sourceMesh) return false;
	const thin = mesh as { hasThinInstances?: boolean; thinInstanceCount?: number };
	if (thin.hasThinInstances && !thin.thinInstanceCount) return false;
	const material = mesh.material;
	if (!material) return false;
	if (material.alpha < 1 || material.needAlphaBlendingForMesh(mesh)) return false;
	return true;
}

function stands(mesh: AbstractMesh, ground: number): boolean {
	// A thin-instanced set's own box is its source's, wherever its copies stand: count it as standing.
	if ((mesh as { hasThinInstances?: boolean }).hasThinInstances) return true;
	mesh.computeWorldMatrix(true);
	const box = mesh.getBoundingInfo().boundingBox;
	if (box.maximumWorld.y < ground + STANDS) return false;
	return box.maximumWorld.y - box.minimumWorld.y > FLAT;
}

/**
 * Every mesh drawn now, opaque and standing above `ground` (m), that neither
 * casts nor says why not: the mesh's name and the view that made it.
 */
export function auditShadows(scene: Scene, ground = 0): ShadowFinding[] {
	const known = registered(scene);
	const hidden = shadowOnly(scene);
	const found: ShadowFinding[] = [];
	for (const mesh of scene.meshes) {
		if (!draws(mesh, hidden) || shadowOptOut(mesh) || castsNow(mesh, known)) continue;
		if (!stands(mesh, ground)) continue;
		found.push({ mesh: mesh.name, view: shadowViewOf(mesh.name) });
	}
	return found;
}
