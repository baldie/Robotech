import { Engine } from '@babylonjs/core/Engines/engine';
import { advance, createAccumulator } from './core/loop';
import { startMusic } from './ui/music';
import { createScene } from './render/scene';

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
