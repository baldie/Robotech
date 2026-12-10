// A mesh's triangles rewritten in place (#454): a fallen building's made
// degenerate, or its rubble's written over its own.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';

/**
 * A mesh's index buffer kept on the CPU too, so runs of it can be rewritten
 * (#454): a fallen building's triangles made degenerate, or its rubble's
 * written over its own. The whole buffer goes up again after a change: a
 * tile's is a few hundred kilobytes, once a collapse.
 */
export class IndexEditor {
	private readonly indices: Uint32Array;
	private readonly saved = new Map<number, Uint32Array>();
	private dirty = false;

	constructor(
		private readonly mesh: Mesh,
		indices: ArrayLike<number>
	) {
		this.indices = Uint32Array.from(indices);
	}

	/** Writes `tris` (at most `count` indices) over [start, start + count), the rest degenerate. */
	write(start: number, count: number, tris: ArrayLike<number> = []): void {
		if (!this.saved.has(start)) this.saved.set(start, this.indices.slice(start, start + count));
		const fit = Math.min(count, tris.length);
		const n = fit - (fit % 3);
		for (let i = 0; i < n; i++) this.indices[start + i] = tris[i]!;
		// Every corner on one vertex: a triangle of no area, which draws nothing.
		this.indices.fill(0, start + n, start + count);
		this.dirty = true;
	}

	/** Every run written put back as built. */
	restore(): void {
		for (const [start, was] of this.saved) this.indices.set(was, start);
		if (this.saved.size) this.dirty = true;
		this.saved.clear();
	}

	/** Sends the buffer up if anything changed. */
	flush(): void {
		if (!this.dirty) return;
		this.dirty = false;
		const buffer = this.mesh.geometry?.getIndexBuffer();
		if (buffer) this.mesh.getEngine().updateDynamicIndexBuffer(buffer, this.indices, 0);
	}
}
