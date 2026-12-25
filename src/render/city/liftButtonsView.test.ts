import { afterEach, describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import type { InternalTexture } from '@babylonjs/core/Materials/Textures/internalTexture';
import { Scene } from '@babylonjs/core/scene';
import { createLiftButtonsView } from './liftButtonsView';

/** Enough of a canvas for the panel's texture: Node has none. */
class FakeCanvas {
	constructor(
		readonly width: number,
		readonly height: number
	) {}
	getContext() {
		return {};
	}
}

afterEach(() => vi.unstubAllGlobals());

describe('the lift button panel', () => {
	it('is ready before any lift is ridden, so the loading card does not wait on it (#3094)', () => {
		vi.stubGlobal('OffscreenCanvas', FakeCanvas);
		const engine = new NullEngine();
		// As WebGL has them: a canvas texture is not ready until its first upload.
		const blank = { isReady: false } as InternalTexture;
		engine.createDynamicTexture = () => blank;
		engine.updateDynamicTexture = (texture) => {
			if (texture) texture.isReady = true;
		};
		const scene = new Scene(engine);

		createLiftButtonsView(scene);

		expect(scene.textures.map((t) => t.name)).toEqual(['Lift buttons']);
		expect(scene.textures.filter((t) => !t.isReady())).toEqual([]);
		expect(scene.getMeshByName('Lift buttons')!.isEnabled()).toBe(false);
	});
});
