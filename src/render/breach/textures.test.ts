import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InternalTexture } from '@babylonjs/core/Materials/Textures/internalTexture';
import { frameByFrame, paintLater, type CanvasLike } from './textures';

let engine: NullEngine;
let scene: Scene;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => {
	scene.dispose();
	engine.dispose();
});

/** A canvas that records its size and hands back a tiny PNG-ish blob. */
function fakeCanvas(width: number, height: number): CanvasLike {
	return {
		width,
		height,
		getContext: () => ({}) as CanvasRenderingContext2D,
		toBlob: (done: (blob: Blob | null) => void) => done(new Blob([new Uint8Array(4)]))
	};
}

/** Collects scheduled jobs so a test decides when they run (frameByFrame in the game). */
function manualSchedule() {
	const queue: (() => void)[] = [];
	return {
		schedule: (job: () => void) => queue.push(job),
		runAll: () => {
			while (queue.length) queue.shift()!();
		}
	};
}

describe('paintLater', () => {
	it('paints nothing during the call: boot never waits on the city (#201 review)', () => {
		const paint = vi.fn();
		const later = manualSchedule();
		paintLater(scene, [{ name: 'x', paint, width: 64, height: 32, wrap: false, use: () => {} }], {
			make: fakeCanvas,
			schedule: later.schedule
		});
		expect(paint).not.toHaveBeenCalled();
		later.runAll();
		expect(paint).toHaveBeenCalledOnce();
	});

	it('uploads the canvas the right way up, and lets the canvas go afterwards', async () => {
		const later = manualSchedule();
		const made: CanvasLike[] = [];
		const used: BaseTexture[] = [];
		const { ready } = paintLater(
			scene,
			[
				{
					name: 'far',
					paint: () => {},
					width: 64,
					height: 16,
					wrap: false,
					use: (t) => used.push(t)
				},
				{
					name: 'tile',
					paint: () => {},
					width: 32,
					height: 32,
					wrap: true,
					use: (t) => used.push(t)
				}
			],
			{
				make: (w, h) => {
					const canvas = fakeCanvas(w, h);
					made.push(canvas);
					return canvas;
				},
				schedule: later.schedule
			}
		);
		later.runAll();
		await ready;
		expect(used).toHaveLength(2);
		for (const texture of used) {
			expect(texture).toBeInstanceOf(Texture);
			// A 2D canvas's top row is the top of the picture: v = 1 is up.
			expect((texture as Texture).invertY).toBe(true);
		}
		expect(used[0]!.wrapU).toBe(Texture.CLAMP_ADDRESSMODE);
		expect(used[1]!.wrapU).toBe(Texture.WRAP_ADDRESSMODE);
		for (const canvas of made) expect(canvas.width * canvas.height).toBe(0);
	});

	it('paints everything left at once when hurried, as the camera nears', () => {
		const paint = vi.fn();
		const clock = manualSchedule();
		const painting = paintLater(
			scene,
			[{ name: 'x', paint, width: 8, height: 8, wrap: true, use: () => {} }],
			{ make: fakeCanvas, schedule: clock.schedule }
		);
		painting.hurry();
		expect(paint).toHaveBeenCalledOnce();
		clock.runAll();
		expect(paint).toHaveBeenCalledOnce();
	});

	it('settles without a canvas (no DOM), keeping the placeholder', async () => {
		const use = vi.fn();
		const later = manualSchedule();
		const { ready } = paintLater(
			scene,
			[{ name: 'x', paint: () => {}, width: 8, height: 8, wrap: true, use }],
			{ make: () => null, schedule: later.schedule }
		);
		later.runAll();
		await ready;
		expect(use).not.toHaveBeenCalled();
	});
});

describe('frameByFrame', () => {
	it('runs nothing until the scene draws, then one job a frame (#201: the capture steps frames, not timers)', () => {
		new FreeCamera('eye', Vector3.Zero(), scene);
		const ran: number[] = [];
		const schedule = frameByFrame(scene);
		schedule(() => ran.push(1));
		schedule(() => ran.push(2));
		expect(ran).toEqual([]);
		scene.render();
		expect(ran).toEqual([1]);
		scene.render();
		expect(ran).toEqual([1, 2]);
		scene.render();
		expect(ran).toEqual([1, 2]);
	});
});

describe('paintLater, when things go wrong (#201 review)', () => {
	const job = (over: Partial<Parameters<typeof paintLater>[1][number]> = {}) => ({
		name: 'x',
		paint: () => {},
		width: 8,
		height: 8,
		wrap: true,
		use: vi.fn(),
		...over
	});

	it('survives a painter that throws: warns, lets the canvas go, and settles', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const canvas = fakeCanvas(8, 8);
		const later = manualSchedule();
		const bad = job({
			paint: () => {
				throw new Error('no 2D context today');
			}
		});
		const { ready } = paintLater(scene, [bad], { make: () => canvas, schedule: later.schedule });
		expect(() => later.runAll()).not.toThrow();
		await ready;
		expect(warn).toHaveBeenCalled();
		expect(canvas.width * canvas.height).toBe(0);
		expect(bad.use).not.toHaveBeenCalled();
	});

	it('settles when the canvas will not encode (toBlob gives null), and lets it go', async () => {
		const canvas: CanvasLike = { ...fakeCanvas(8, 8), toBlob: (done) => done(null) };
		const later = manualSchedule();
		const quiet = job();
		const { ready } = paintLater(scene, [quiet], { make: () => canvas, schedule: later.schedule });
		later.runAll();
		await ready;
		expect(canvas.width * canvas.height).toBe(0);
		expect(quiet.use).not.toHaveBeenCalled();
	});

	it('settles when the image will not load, disposing the texture and revoking its URL', async () => {
		const revoke = vi.spyOn(URL, 'revokeObjectURL');
		vi.spyOn(engine, 'createTexture').mockImplementation(((...args: unknown[]) => {
			const onError = args[6] as ((message?: string) => void) | null;
			setTimeout(() => onError?.('decode failed'));
			return new InternalTexture(engine, 1);
		}) as never);
		const disposed = vi.spyOn(Texture.prototype, 'dispose');
		const later = manualSchedule();
		const broken = job();
		const { ready } = paintLater(scene, [broken], { make: fakeCanvas, schedule: later.schedule });
		later.runAll();
		await ready;
		expect(broken.use).not.toHaveBeenCalled();
		expect(revoke).toHaveBeenCalledOnce();
		expect(disposed).toHaveBeenCalled();
	});
});

describe('frameByFrame, tidying up (#201 review)', () => {
	it('stops listening to frames once its queue is empty, and starts again for a new job', async () => {
		new FreeCamera('eye', Vector3.Zero(), scene);
		// Babylon drops an observer that removes itself mid-notify a tick later.
		const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
		const before = scene.onAfterRenderObservable.observers.length;
		const schedule = frameByFrame(scene);
		schedule(() => {});
		expect(scene.onAfterRenderObservable.observers.length).toBe(before + 1);
		scene.render();
		await tick();
		expect(scene.onAfterRenderObservable.observers.length).toBe(before);
		const ran = vi.fn();
		schedule(ran);
		scene.render();
		expect(ran).toHaveBeenCalledOnce();
		await tick();
		expect(scene.onAfterRenderObservable.observers.length).toBe(before);
	});
});
