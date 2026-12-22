import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { expect, it } from 'vitest';

it('keeps bone matrices in a texture by default, as Babylon 9.38 does', () => {
	// As uniforms, a 90-joint skin needs ~360 vertex vectors; weak GPUs guarantee 256 and draw nothing.
	const engine = new NullEngine();
	const scene = new Scene(engine);
	try {
		expect(new Skeleton('s', 's', scene).useTextureToStoreBoneMatrices).toBe(true);
	} finally {
		engine.dispose();
	}
});
