import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

/** Collects scheduled jobs so a test decides when "idle" comes. */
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
		const idle = manualSchedule();
		paintLater(scene, [{ name: 'x', paint, width: 64, height: 32, wrap: false, use: () => {} }], {
			make: fakeCanvas,
			schedule: idle.schedule
		});
		expect(paint).not.toHaveBeenCalled();
		idle.runAll();
		expect(paint).toHaveBeenCalledOnce();
	});

	it('uploads the canvas the right way up, and lets the canvas go afterwards', async () => {
		const idle = manualSchedule();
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
				schedule: idle.schedule
			}
		);
		idle.runAll();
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
		const idle = manualSchedule();
		const later = paintLater(
			scene,
			[{ name: 'x', paint, width: 8, height: 8, wrap: true, use: () => {} }],
			{ make: fakeCanvas, schedule: idle.schedule }
		);
		later.hurry();
		expect(paint).toHaveBeenCalledOnce();
		idle.runAll();
		expect(paint).toHaveBeenCalledOnce();
	});

	it('settles without a canvas (no DOM), keeping the placeholder', async () => {
		const use = vi.fn();
		const idle = manualSchedule();
		const { ready } = paintLater(
			scene,
			[{ name: 'x', paint: () => {}, width: 8, height: 8, wrap: true, use }],
			{ make: () => null, schedule: idle.schedule }
		);
		idle.runAll();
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
