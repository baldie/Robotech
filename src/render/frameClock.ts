/**
 * The render's own clocks at a different speed (#460): MIA's slow motion and
 * then its freeze frame. Much of what draws keeps time from the engine's frame
 * delta inside `scene.render()` (the city's smoke and tram, the space battle,
 * the heat shimmer) rather than from the run, so the frame cannot freeze
 * without them. `scaled` runs one draw with that delta, and the scene's
 * animations, at `scale`; outside it the delta is the engine's own, so the
 * game loop still measures real time.
 */
import type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
import type { Scene } from '@babylonjs/core/scene';

export function createFrameClock(engine: AbstractEngine, scene: Scene) {
	const real = engine.getDeltaTime.bind(engine);
	let scale = 1;
	engine.getDeltaTime = () => (scale === 1 ? real() : real() * scale);
	return {
		scaled<T>(by: number, draw: () => T): T {
			if (by === 1) return draw();
			scale = by;
			const animations = scene.animationTimeScale;
			scene.animationTimeScale = animations * by;
			try {
				return draw();
			} finally {
				scale = 1;
				scene.animationTimeScale = animations;
			}
		}
	};
}
