// The enemies the city's shadow pass draws (#1131): every foe the foe views
// registered (casters.ts), whatever its kind, chosen per frame by the
// shadows' budget; and the other players' bodies in the multiplayer tracer
// (#1645, casters.ts remoteCasters), each its biggest parts, in a pool of
// their own (#2237). Kept apart from
// shadowRig.ts so a test can run it on a plain scene.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { foeCasters, remoteCasters } from '../casters';
import { boxInSquare, FOE_PART_MAX, REMOTE_BODY_BUDGET } from './shadowMath';

/** A body's parts that cast: all of a foe's, a remote Veritech's biggest (#2237). */
type Body = { readonly meshes: ReadonlySet<AbstractMesh> };

/** Whether a part can be drawn into the pass this frame at all. */
function drawable(mesh: AbstractMesh): boolean {
	if (mesh.isDisposed() || !mesh.isEnabled() || !mesh.isVisible) return false;
	if (mesh.getTotalVertices() === 0) return false;
	return mesh.getTotalIndices() / 3 <= FOE_PART_MAX;
}

/** Each remote body's chosen parts, kept until which of its parts show changes. */
const chosen = new WeakMap<Body, { live: number; parts: AbstractMesh[] }>();

/**
 * A remote body's parts that cast (#2237): the biggest first until
 * REMOTE_BODY_BUDGET is spent, as the player's own craft is chosen
 * (shadowRig craftCasters). A Veritech is 151k triangles; from the sun its
 * shadow is its wings, body and tails. A pilot fits whole.
 */
function remoteParts(body: Body): readonly AbstractMesh[] {
	let live = 0;
	for (const mesh of body.meshes) if (drawable(mesh)) live++;
	const held = chosen.get(body);
	if (held && held.live === live) return held.parts;
	const sized: { mesh: AbstractMesh; radius: number; tris: number }[] = [];
	for (const mesh of body.meshes) {
		if (!drawable(mesh)) continue;
		mesh.computeWorldMatrix(true);
		const radius = mesh.getBoundingInfo().boundingSphere.radiusWorld;
		sized.push({ mesh, radius, tris: mesh.getTotalIndices() / 3 });
	}
	sized.sort((a, b) => b.radius - a.radius);
	const parts: AbstractMesh[] = [];
	let spent = 0;
	for (const { mesh, tris } of sized) {
		if (spent + tris > REMOTE_BODY_BUDGET) continue;
		spent += tris;
		parts.push(mesh);
	}
	chosen.set(body, { live, parts });
	return parts;
}

/**
 * The foes' (and remote bodies') meshes that cast this frame, into `out`:
 * each shown foe's drawn parts, the foe nearest `focus` first, whole foes only, until `budget`
 * triangles are spent. The other players' bodies (#1645) draw from a pool of
 * their own of the same size, each its biggest parts (#2237: a whole Veritech
 * never fit, and it must not starve the foes). `near` may leave a part out (a
 * cascade's square).
 */
export function gatherFoeCasters(
	scene: Scene,
	focus: { readonly x: number; readonly y: number; readonly z: number },
	budget: number,
	out: AbstractMesh[],
	near: (mesh: AbstractMesh) => boolean = () => true
): AbstractMesh[] {
	out.length = 0;
	const pools: { parts: AbstractMesh[]; tris: number; d: number }[][] = [[], []];
	const gather = (pool: number, from: Iterable<AbstractMesh>) => {
		const parts: AbstractMesh[] = [];
		let tris = 0;
		let d = Infinity;
		for (const mesh of from) {
			if (!drawable(mesh)) continue;
			const c = mesh.getBoundingInfo().boundingSphere.centerWorld;
			if (!near(mesh)) continue;
			d = Math.min(d, (c.x - focus.x) ** 2 + (c.y - focus.y) ** 2 + (c.z - focus.z) ** 2);
			parts.push(mesh);
			tris += mesh.getTotalIndices() / 3;
		}
		if (parts.length) pools[pool]!.push({ parts, tris, d });
	};
	for (const foe of foeCasters(scene)) gather(0, foe.meshes);
	for (const remote of remoteCasters(scene)) gather(1, remoteParts(remote));
	for (const shown of pools) {
		shown.sort((a, b) => a.d - b.d);
		let spent = 0;
		for (const body of shown) {
			if (spent + body.tris > budget) continue;
			spent += body.tris;
			out.push(...body.parts);
		}
	}
	return out;
}

/**
 * Whether a mesh's world box reaches the square of the cascade whose light
 * matrix is in `matrix` (shadowMath lightMatrix), read each call: the rig
 * copies each cascade's matrix in before it gathers for it.
 */
export function inSquareOf(matrix: Float32Array): (mesh: AbstractMesh) => boolean {
	const bounds: [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];
	return (mesh) => {
		const box = mesh.getBoundingInfo().boundingBox;
		const lo = box.minimumWorld;
		const hi = box.maximumWorld;
		bounds[0] = lo.x;
		bounds[1] = lo.y;
		bounds[2] = lo.z;
		bounds[3] = hi.x;
		bounds[4] = hi.y;
		bounds[5] = hi.z;
		return boxInSquare(matrix, bounds);
	};
}
