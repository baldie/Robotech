import type { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { pickPrecompile, precompile } from './precompile';

function fake(over: { ready?: boolean; thin?: boolean; vertices?: number; material?: boolean }) {
	const compile = vi.fn(() => Promise.resolve());
	return {
		compile,
		mesh: {
			material: over.material === false ? null : { name: 'm', forceCompilationAsync: compile },
			subMeshes: [{}],
			getTotalVertices: () => over.vertices ?? 3,
			isDisposed: () => false,
			isReady: () => over.ready ?? false,
			hasThinInstances: over.thin ?? false,
			instances: []
		}
	};
}

describe('precompile (#795)', () => {
	it('starts compiling what is not ready, instanced as it draws, and leaves the rest', () => {
		const cold = fake({});
		const thin = fake({ thin: true });
		const warm = fake({ ready: true });
		const empty = fake({ vertices: 0 });
		const bare = fake({ material: false });
		const scene = {
			meshes: [cold, thin, warm, empty, bare].map((f) => f.mesh)
		} as unknown as Scene;
		expect(precompile(scene)).toBe(2);
		expect(cold.compile).toHaveBeenCalledWith(cold.mesh, { useInstances: false });
		expect(thin.compile).toHaveBeenCalledWith(thin.mesh, { useInstances: true });
		expect(warm.compile).not.toHaveBeenCalled();
		expect(empty.compile).not.toHaveBeenCalled();
	});
});

describe('pickPrecompile (#795)', () => {
	it('is on unless the link says off', () => {
		expect(pickPrecompile('')).toBe(true);
		expect(pickPrecompile('?biome=city&precompile=on')).toBe(true);
		expect(pickPrecompile('?precompile=off')).toBe(false);
		expect(pickPrecompile('?biome=city&precompile=off')).toBe(false);
	});
});
