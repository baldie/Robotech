import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firstFrames, READY_FRAMES, WORLD_FRAMES, type ReadyScene } from './biomeReady';

/** A scene that draws only when told to, as a page's does only while it is shown. */
function stage(more = 0) {
	const watchers = new Set<() => void>();
	const scene = {
		ready: true,
		meshes: [],
		isReady: () => scene.ready,
		onAfterRenderObservable: {
			add: (w: () => void) => (watchers.add(w), w),
			remove: (w: () => void) => watchers.delete(w)
		}
	};
	const draw = async (frames = 1) => {
		for (let i = 0; i < frames; i++) {
			for (const w of [...watchers]) w();
			await vi.advanceTimersByTimeAsync(0);
		}
	};
	const done = vi.fn();
	void firstFrames(scene as unknown as ReadyScene, 1000, more).then(done);
	return { scene, draw, done };
}

describe('the first frames of a joined world (#2876)', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('waits for the scene to be ready, then for frames of it', async () => {
		const { scene, draw, done } = stage();
		scene.ready = false;
		await draw(10);
		expect(done).not.toHaveBeenCalled();
		scene.ready = true;
		await draw(READY_FRAMES + 1);
		expect(done).toHaveBeenCalled();
	});

	it('gives up on a scene that never says ready, so the cover comes down', async () => {
		const { scene, draw, done } = stage();
		scene.ready = false;
		await vi.advanceTimersByTimeAsync(1000);
		await draw();
		expect(done).toHaveBeenCalled();
	});

	it('a hidden page draws nothing: the cover holds until it has drawn the world', async () => {
		const { draw, done } = stage();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(done).not.toHaveBeenCalled();
		await draw();
		expect(done).toHaveBeenCalled();
	});

	it('draws the frames asked for past those, however ready the scene says it is (#3221)', async () => {
		const { scene, draw, done } = stage(WORLD_FRAMES);
		await draw(READY_FRAMES);
		scene.ready = false;
		await draw(WORLD_FRAMES);
		expect(done).not.toHaveBeenCalled();
		await draw();
		expect(done).toHaveBeenCalled();
	});

	it('stops those at a cap: a slow machine is not long in a world unseen (#3221)', async () => {
		const { draw, done } = stage(WORLD_FRAMES);
		await draw(READY_FRAMES + 2);
		await vi.advanceTimersByTimeAsync(1000);
		await draw();
		expect(done).toHaveBeenCalled();
	});
});
