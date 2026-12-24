import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Scene } from '@babylonjs/core/scene';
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
			isVerticesDataPresent: () => false,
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

describe('a pool still empty (#2954)', () => {
	/** A mesh with a thin-instance buffer and none in it, and how its material was asked for. */
	function pool(count: number) {
		const scene = new Scene(new NullEngine());
		const mesh = CreateBox('pool', {}, scene);
		mesh.thinInstanceSetBuffer('matrix', new Float32Array(4 * 16), 16, false);
		mesh.thinInstanceCount = count;
		mesh.isVisible = false;
		const material = new ShaderMaterial('pool', scene, 'pool', { attributes: ['position'] });
		const asked: { instances: boolean; thin: boolean }[] = [];
		material.isReady = (m, useInstances) => {
			asked.push({ instances: !!useInstances, thin: !!m?.hasThinInstances });
			return false;
		};
		material.isReadyForSubMesh = (m, _sub, useInstances) => material.isReady(m, useInstances);
		material.forceCompilationAsync = () => Promise.resolve();
		mesh.material = material;
		return { scene, mesh, asked };
	}

	it('compiles as it will draw, instanced, never as a plain mesh', () => {
		const { scene, asked } = pool(0);
		expect(precompile(scene)).toBe(1);
		expect(asked.length).toBeGreaterThan(0);
		expect(asked.every((a) => a.instances && a.thin)).toBe(true);
	});

	it('is still empty and hidden afterwards', () => {
		const { scene, mesh } = pool(0);
		precompile(scene);
		expect(mesh.hasThinInstances).toBe(false);
		expect(mesh.thinInstanceCount).toBe(0);
		expect(mesh.isVisible).toBe(false);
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
