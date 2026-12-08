// The city's painted textures arrive after boot (#201 review): the scene starts
// on a placeholder, and each canvas is painted after a frame has drawn, one a
// frame (or all at once, when the camera nears the breach), encoded off the main thread by toBlob, and
// uploaded as an ordinary image texture. The canvas is then let go: Babylon
// keeps the blob's URL, not 16 MB of pixels, for a context-loss rebuild.
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Scene } from '@babylonjs/core/scene';
import { CITY_LOOK } from '../city/looks';
import type { Painter } from './paint';

/** The part of an HTMLCanvasElement used here, so tests can stand one in. */
export interface CanvasLike {
	width: number;
	height: number;
	getContext(kind: '2d'): CanvasRenderingContext2D | null;
	toBlob(done: (blob: Blob | null) => void, type?: string): void;
}

export interface PaintJob {
	readonly name: string;
	readonly paint: Painter;
	readonly width: number;
	readonly height: number;
	/** Repeat (a tile) or clamp (one picture). */
	readonly wrap: boolean;
	/** Hands over the painted texture once it has loaded. */
	readonly use: (texture: BaseTexture) => void;
}

export interface PaintOptions {
	/** Makes a canvas, or null where there is no DOM. */
	readonly make?: (width: number, height: number) => CanvasLike | null;
	/** Runs a job later; by default one a frame once the scene draws (frameByFrame). */
	readonly schedule?: (job: () => void) => void;
}

export interface PaintLater {
	/** Settles when every job has loaded or failed: the visual capture waits on it. */
	readonly ready: Promise<void>;
	/** Paints every job not yet painted, now. */
	hurry(): void;
}

function domCanvas(width: number, height: number): CanvasLike | null {
	if (typeof document === 'undefined') return null;
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

/**
 * Runs queued jobs one per drawn frame, after the frame. Frames, not timers or
 * idle callbacks: boot is over by the first frame, and the visual capture
 * (tools/visual/capture.ts) steps frames on a paused fake clock, under which a
 * timer would never fire and an idle callback would land on no fixed frame.
 */
export function frameByFrame(scene: Scene): (job: () => void) => void {
	const queue: (() => void)[] = [];
	let observer: ReturnType<typeof scene.onAfterRenderObservable.add> | null = null;
	const next = () => {
		queue.shift()?.();
		// Nothing left: stop listening to every frame until a job comes.
		if (queue.length === 0 && observer) {
			scene.onAfterRenderObservable.remove(observer);
			observer = null;
		}
	};
	return (job) => {
		queue.push(job);
		observer ??= scene.onAfterRenderObservable.add(next);
	};
}

/** A 1 x 1 stand-in, the city's haze, while the real textures paint (#301). */
export function placeholder(scene: Scene): BaseTexture {
	return RawTexture.CreateRGBATexture(
		new Uint8Array([...CITY_LOOK.haze.map((v) => Math.round(v * 255)), 255]),
		1,
		1,
		scene,
		false
	);
}

export function paintLater(
	scene: Scene,
	jobs: readonly PaintJob[],
	{ make = domCanvas, schedule = frameByFrame(scene) }: PaintOptions = {}
): PaintLater {
	const pending = new Set<PaintJob>(jobs);
	const done: (() => void)[] = [];
	const settled = jobs.map(() => new Promise<void>((resolve) => done.push(resolve)));

	function run(job: PaintJob) {
		if (!pending.delete(job)) return;
		const finish = done[jobs.indexOf(job)]!;
		let canvas: CanvasLike | null = null;
		const release = () => {
			if (!canvas) return;
			canvas.width = 0;
			canvas.height = 0;
		};
		try {
			canvas = make(job.width, job.height);
			const ctx = canvas?.getContext('2d');
			if (!canvas || !ctx) {
				finish();
				return;
			}
			job.paint(ctx, job.width, job.height);
			const painted = canvas;
			painted.toBlob((blob) => {
				release();
				if (!blob) {
					finish();
					return;
				}
				// Kept while the texture lives: a lost context reloads it from the URL.
				const url = URL.createObjectURL(blob);
				const texture: Texture = new Texture(url, scene, {
					noMipmap: false,
					invertY: true,
					samplingMode: Texture.TRILINEAR_SAMPLINGMODE,
					forcedExtension: '.png',
					onLoad: () => {
						job.use(texture);
						finish();
					},
					onError: () => {
						// The placeholder stays; nothing keeps the failed image.
						texture.dispose();
						URL.revokeObjectURL(url);
						finish();
					}
				});
				const mode = job.wrap ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
				texture.wrapU = mode;
				texture.wrapV = mode;
				texture.anisotropicFilteringLevel = 8;
				texture.name = job.name;
			}, 'image/png');
		} catch (error) {
			// Runs inside a frame: a throw here would stop the render loop.
			console.warn(`The breach's ${job.name} texture did not paint; the placeholder stays.`, error);
			release();
			finish();
		}
	}

	for (const job of jobs) schedule(() => run(job));
	return {
		ready: Promise.all(settled).then(() => undefined),
		hurry() {
			for (const job of [...pending]) run(job);
		}
	};
}
