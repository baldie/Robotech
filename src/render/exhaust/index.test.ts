import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, expect, it, vi } from 'vitest';
import { QUADRONO_NOZZLES } from '../../core/exhaust/nozzles';
import { pickBurner } from '../../core/exhaust/plume';
import { createExhaust } from './index';

afterEach(() => vi.restoreAllMocks());

it('compiles a plume shader when the burner is built, so the first frame it shows does not stall (#91 review)', async () => {
	const compile = vi.spyOn(ShaderMaterial.prototype, 'forceCompilationAsync');
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		const exhaust = createExhaust(scene, pickBurner('?burner=a'));
		const parent = new TransformNode('pivot', scene);
		const burner = exhaust.craft('Intruder', parent, QUADRONO_NOZZLES, exhaust.look!.quadrono);
		expect(compile).toHaveBeenCalledWith(burner.mesh);
		await expect(burner.compiled).resolves.toBeUndefined();
	} finally {
		scene.dispose();
		engine.dispose();
	}
});
