import { Engine } from '@babylonjs/core/Engines/engine';
import { advance, createAccumulator } from './core/loop';
import { startMusic } from './ui/music';
import { removeCdnDependencies } from './render/decoders';
import { createScene } from './render/scene';

// First, and here rather than inside a scene: it mutates Babylon's process-wide
// statics, it takes no scene, and it has to precede the first model load -
// including one from a preloader or a splash that never builds a scene. Once a
// decoder has been built it cannot be re-pointed, so earliest is safest. Without
// it the game fetches its geometry decoders, and its loading-screen logo, from
// cdn.babylonjs.com, and shows no mech at all where that is blocked.
removeCdnDependencies();

const canvas = document.getElementById('scene');
if (!(canvas instanceof HTMLCanvasElement)) {
	throw new Error('missing #scene canvas');
}

const musicButton = document.getElementById('music');
if (!(musicButton instanceof HTMLButtonElement)) throw new Error('missing music button');
startMusic(musicButton);

const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true }, true);
const game = createScene(engine, canvas);

let accumulator = createAccumulator();

engine.runRenderLoop(() => {
	accumulator = advance(accumulator, engine.getDeltaTime());
	for (let i = 0; i < accumulator.steps; i += 1) {
		game.step();
	}
	game.render();
});

window.addEventListener('resize', () => engine.resize());
