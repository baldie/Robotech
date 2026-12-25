import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { biomeReady, firstFrames, READY_FRAMES, type ReadyOptions } from './biomeReady';
import { BACKDROP_SETTLED, CITY_PROPS_SETTLED, type SettledTarget } from './settle';

const CAP_MS = 1000;

/**
 * Each `isReady()` compiles whatever is missing on the spot, so one asked after the
 * wait gave up is a freeze under a player already flying. A real Babylon scene, whose
 * own `whenReadyAsync` goes on asking by itself.
 */
describe('a ready wait that gave up leaves nothing on the scene (#3028)', () => {
	let engine: NullEngine;
	let scene: Scene;
	let ready: boolean;
	let asked: number;

	beforeEach(() => {
		vi.useFakeTimers();
		engine = new NullEngine();
		scene = new Scene(engine);
		ready = false;
		asked = 0;
		scene.isReady = () => {
			asked++;
			return ready;
		};
	});
	afterEach(() => {
		scene.dispose();
		engine.dispose();
		vi.useRealTimers();
	});

	/** Frames at 60 Hz: what hangs on the end of each, and the timers between them. */
	async function draw(frames: number) {
		for (let i = 0; i < frames; i++) {
			scene.onAfterRenderObservable.notifyObservers(scene);
			await vi.advanceTimersByTimeAsync(16);
		}
	}
	/** Observers are taken off a timer after they are removed, so a frame or two later. */
	const watching = () => scene.onAfterRenderObservable.hasObservers();

	function biome(opts: Partial<ReadyOptions> = {}) {
		const answer = vi.fn();
		const target: SettledTarget = { [BACKDROP_SETTLED]: true, [CITY_PROPS_SETTLED]: true };
		void biomeReady(scene, {
			city: true,
			precompile: false,
			capMs: CAP_MS,
			target,
			...opts
		}).then(answer);
		return answer;
	}

	it('the first frames stop asking, and their callback is gone', async () => {
		const done = vi.fn();
		void firstFrames(scene, CAP_MS).then(done);
		await draw(5);
		expect(asked).toBeGreaterThan(0);
		await vi.advanceTimersByTimeAsync(CAP_MS);
		await draw(2);
		expect(done).toHaveBeenCalled();
		asked = 0;
		await draw(300);
		expect(asked, 'asked in flight').toBe(0);
		expect(watching()).toBe(false);
	});

	it('the biome wait stops asking when it gave up on the shaders', async () => {
		const answer = biome();
		await draw(5);
		expect(asked).toBeGreaterThan(0);
		await vi.advanceTimersByTimeAsync(CAP_MS);
		expect(answer).toHaveBeenCalledWith(false);
		asked = 0;
		await draw(300);
		expect(asked, 'asked in flight').toBe(0);
		expect(watching()).toBe(false);
	});

	it('the biome wait takes nothing up again when a load it gave up on lands late', async () => {
		const target: SettledTarget = { [BACKDROP_SETTLED]: true };
		const arm = vi.fn(() => Promise.resolve());
		const answer = biome({ target, arm });
		await draw(5);
		await vi.advanceTimersByTimeAsync(CAP_MS);
		expect(answer).toHaveBeenCalledWith(false);
		await draw(2);
		expect(watching()).toBe(false);
		target[CITY_PROPS_SETTLED] = true;
		await draw(30);
		expect(arm, 'armed in flight').not.toHaveBeenCalled();
		expect(asked).toBe(0);
	});

	it('the biome wait puts culling back as it gives up in a warm pass, not frames later', async () => {
		ready = true;
		const answer = biome();
		await draw(1);
		expect(scene.skipFrustumClipping).toBe(true);
		// A page that draws no more (hidden): the pass can never finish by itself.
		await vi.advanceTimersByTimeAsync(CAP_MS);
		expect(answer).toHaveBeenCalledWith(false);
		expect(scene.skipFrustumClipping).toBe(false);
	});

	it('the biome wait still waits for a scene that says ready late', async () => {
		const answer = biome();
		await draw(20);
		expect(answer).not.toHaveBeenCalled();
		ready = true;
		await draw(10 + 2 * READY_FRAMES);
		expect(answer).toHaveBeenCalledWith(true);
		await draw(2);
		expect(watching()).toBe(false);
	});
});
