/**
 * Whether a city shadow map must be drawn again this frame (#795). A map is
 * the same picture as last time when everything that goes into it is: its
 * light matrix, the meshes in its list, and for each of those whether it
 * draws, how many instances it draws, and where it stands (the craft's parts
 * move; the hulls' and the props' world matrices are fixed, their instances
 * counted by the rig's own version), and for a skinned one its pose: a pod
 * looking around (#805, #1394) turns only its bones, its world matrix still
 * (#1666). Compared exactly, so a skipped pass leaves the very texels a drawn
 * one would have.
 */
import type { Skeleton } from '@babylonjs/core/Bones/skeleton';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

const revisions = new WeakMap<AbstractMesh, number>();

/**
 * A caster that moves by rewriting its vertices (the birds, #3526) keeps its
 * world matrix, so say so here each time it does: the maps drawing it then
 * redraw, and only then.
 */
export function vertexEdited(mesh: AbstractMesh): void {
	revisions.set(mesh, (revisions.get(mesh) ?? 0) + 1);
}

/** What of a mesh goes into the map. */
export interface Drawn {
	readonly mesh: AbstractMesh;
	/** Its world matrix, for a mesh that moves; null for one fixed in place. */
	readonly world: ArrayLike<number> | null;
}

export class MapState {
	private matrix = new Float64Array(16).fill(NaN);
	private meshes: AbstractMesh[] = [];
	private state: number[] = [];
	private version = NaN;

	/**
	 * Records this frame's inputs; true when any differs from the last frame
	 * recorded (always on the first).
	 */
	changed(matrix: ArrayLike<number>, version: number, drawn: readonly Drawn[]): boolean {
		let changed = version !== this.version;
		this.version = version;
		for (let k = 0; k < 16; k++) {
			if (this.matrix[k] !== matrix[k]) {
				changed = true;
				this.matrix[k] = matrix[k]!;
			}
		}
		if (drawn.length !== this.meshes.length) {
			changed = true;
			this.meshes.length = drawn.length;
		}
		let s = 0;
		const put = (v: number) => {
			if (this.state[s] !== v) {
				changed = true;
				this.state[s] = v;
			}
			s++;
		};
		// A skeleton's pose once per run of meshes sharing it (a pod's parts).
		let posed: Skeleton | null = null;
		drawn.forEach(({ mesh, world }, i) => {
			if (this.meshes[i] !== mesh) {
				changed = true;
				this.meshes[i] = mesh;
			}
			put(mesh.isEnabled() && mesh.isVisible ? 1 : 0);
			put((mesh as { thinInstanceCount?: number }).thinInstanceCount ?? -1);
			put(revisions.get(mesh) ?? 0);
			put(world ? 16 : 0);
			if (world) for (let k = 0; k < 16; k++) put(world[k]!);
			const skeleton = world ? (mesh.skeleton ?? null) : null;
			put(skeleton ? skeleton.bones.length : -1);
			if (skeleton && skeleton !== posed)
				for (const bone of skeleton.bones) {
					const m = bone.getLocalMatrix().m;
					for (let k = 0; k < 16; k++) put(m[k]!);
				}
			posed = skeleton;
		});
		if (this.state.length !== s) {
			changed = true;
			this.state.length = s;
		}
		return changed;
	}

	/** Forgets the last frame: the next is drawn whatever it holds. */
	reset(): void {
		this.version = NaN;
	}
}
