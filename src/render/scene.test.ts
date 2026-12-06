import { Skeleton } from '@babylonjs/core/Bones/skeleton';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createScene } from './scene';

/**
 * The join between `storeBoneMatricesInTexture` and the code that has to call
 * it.
 *
 * The module is tested on its own, and it would stay green if `createScene`
 * stopped calling it. That is the failure this file exists to catch:
 * `src/render/scene.ts` is the file `codex/flight-core` rewrites, that one line
 * is among the easiest things in it to lose, and the only symptom in the game
 * would be a mech that never appears on a minimum-spec device. Checked by
 * deleting the call: the test below fails.
 *
 * The other half of the pair, `removeCdnDependencies`, is called from
 * `src/main.ts` — see `src/main.test.ts` for why that one is pinned on source
 * text instead.
 */
let engine: NullEngine;

beforeEach(() => {
	engine = new NullEngine();
});

afterEach(() => {
	engine.dispose();
});

describe('createScene', () => {
	it('configures a skeleton that arrives after the scene is built', async () => {
		const game = createScene(engine, canvas());

		// Switched off before the scene is told about it, so this holds whether
		// Babylon notifies synchronously or - as it does today - a macrotask later.
		const loose = new Skeleton('rig', 'rig', new Scene(engine));
		loose.useTextureToStoreBoneMatrices = false;
		game.scene.addSkeleton(loose);
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(loose.useTextureToStoreBoneMatrices).toBe(true);

		game.dispose();
	});

	it('builds, steps and renders the real scene while doing it', () => {
		const game = createScene(engine, canvas());

		// Without this, the two tests above could pass against a scene that threw
		// halfway through being built. This is the evidence that what they are
		// asserting about is the scene the game actually runs.
		expect(game.scene.meshes.map((mesh) => mesh.name).sort()).toEqual(['block', 'ground']);
		expect(game.scene.activeCamera?.name).toBe('camera');
		game.step();
		game.render();

		game.dispose();
	});
});

/**
 * The canvas `createScene` wants, which it turns out nothing reads.
 *
 * `camera.attachControl(canvas, true)` is the only line in `createScene` that
 * takes it, and in Babylon 9 that parameter is named `ignored` and kept for
 * backward compatibility: the inputs attach through the engine's input element,
 * which a `NullEngine` does not have. So rather than hand-build a DOM stub whose
 * members would be a guess, this throws on **any** property access — if a future
 * Babylon starts reading the canvas, this test says which property it wanted
 * instead of silently handing it `undefined`.
 */
function canvas(): HTMLCanvasElement {
	const refuse = (property: string | symbol): never => {
		throw new Error(
			`createScene read '${String(property)}' off the canvas, which this test only ` +
				`pretends to supply. Give the stub that member, or run this test in a DOM.`
		);
	};
	return new Proxy(
		{},
		{ get: (_target, property) => refuse(property), has: (_target, property) => refuse(property) }
	) as HTMLCanvasElement;
}
