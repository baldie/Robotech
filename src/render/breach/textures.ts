// The city's painted textures arrive after boot (#201 review): the scene starts
// on a placeholder, and each canvas is painted on an idle moment (or at once,
// when the camera nears the breach), encoded off the main thread by toBlob, and
// uploaded as an ordinary image texture. The canvas is then let go: Babylon
// keeps the blob's URL, not 16 MB of pixels, for a context-loss rebuild.
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Scene } from '@babylonjs/core/scene';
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
	/** Runs a job at an idle moment. */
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

function whenIdle(job: () => void): void {
	const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: object) => number })
		.requestIdleCallback;
	if (idle) idle(job, { timeout: 4000 });
	else setTimeout(job, 0);
}

/** A 1 x 1 dark stand-in while the real textures paint. */
export function placeholder(scene: Scene): BaseTexture {
	return RawTexture.CreateRGBATexture(new Uint8Array([20, 22, 28, 255]), 1, 1, scene, false);
}

export function paintLater(
	scene: Scene,
	jobs: readonly PaintJob[],
	{ make = domCanvas, schedule = whenIdle }: PaintOptions = {}
): PaintLater {
	const pending = new Set<PaintJob>(jobs);
	const done: (() => void)[] = [];
	const settled = jobs.map(() => new Promise<void>((resolve) => done.push(resolve)));

	function run(job: PaintJob) {
		if (!pending.delete(job)) return;
		const finish = done[jobs.indexOf(job)]!;
		const canvas = make(job.width, job.height);
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) {
			finish();
			return;
		}
		job.paint(ctx, job.width, job.height);
		canvas.toBlob((blob) => {
			const release = () => {
				canvas.width = 0;
				canvas.height = 0;
			};
			if (!blob) {
				release();
				finish();
				return;
			}
			// Kept, not revoked: a lost context reloads the texture from it.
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
				onError: () => finish()
			});
			const mode = job.wrap ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
			texture.wrapU = mode;
			texture.wrapV = mode;
			texture.anisotropicFilteringLevel = 8;
			texture.name = job.name;
			release();
		}, 'image/png');
	}

	for (const job of jobs) schedule(() => run(job));
	return {
		ready: Promise.all(settled).then(() => undefined),
		hurry() {
			for (const job of [...pending]) run(job);
		}
	};
}
