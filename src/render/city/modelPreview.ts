// "Model preview" (#3246, Experimental `?preview=<word>`): a model stands a few steps from
// where an Earth run starts and goes through its moves for as long as you watch. For
// looking at only: nothing in the rules knows it is there, so you walk round it and
// through it. Which models: ./modelPreviews.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { PREVIEWS, type Preview, type PreviewBody, type PreviewFile } from './modelPreviews';

const word = (search: string, name: string) =>
	new URLSearchParams(search).get(name)?.trim().toLowerCase() ?? '';

// `view`: it only draws; none unless asked for.
export const pickPreview = (search: string): Preview | null =>
	PREVIEWS.find((p) => p.word === word(search, 'preview')) ?? null;

/**
 * `?previewat=<act>,<k>` (capture only; `view`) holds it at one moment, on its own spot, and
 * `?previews=<n>` stands that many of them in rows, to measure a crowd, and
 * `?previewon=<ahead>,<right>` stands it there from the start (m), beside something else.
 */
export function pickPreviewAt(search: string): { act: string; k: number } | null {
	const [act = '', k = '0.5'] = word(search, 'previewat').split(',');
	return act && Number.isFinite(Number(k)) ? { act, k: Number(k) } : null;
}
export function pickPreviews(search: string): number {
	const n = Number(word(search, 'previews') || 1);
	return Number.isInteger(n) ? Math.min(24, Math.max(1, n)) : 1;
}

export function pickPreviewOn(search: string): { ahead: number; right: number } | null {
	const [ahead, right = 0] = word(search, 'previewon').split(',').map(Number);
	return word(search, 'previewon') && Number.isFinite(ahead) && Number.isFinite(right)
		? { ahead: ahead!, right }
		: null;
}

/** Which act the show is in, `seconds` into it. */
export function showing(acts: PreviewFile['acts'], seconds: number): { act: string; k: number } {
	const all = Object.entries(acts);
	const round = all.reduce((sum, [, s]) => sum + s, 0);
	let at = ((seconds % round) + round) % round;
	for (const [act, s] of all) {
		if (at < s) return { act, k: at / s };
		at -= s;
	}
	return { act: all[0]![0], k: 0 };
}

export interface ModelPreview {
	/** `clock`: the frame's own clock (ms), which stands still when the game does. */
	frame(clock: number): void;
	readonly meshes: () => readonly AbstractMesh[];
	/** Settles once they are drawn. */
	readonly ready: Promise<void>;
	dispose(): void;
}

/** Where they stand from `start` (m), facing it: ahead of it, to its right, and how many to a row. */
const PLACE = { ahead: 16, right: 0, apart: 6, row: 3 } as const;

export function createModelPreview(
	scene: Scene,
	preview: Preview,
	start: { readonly x: number; readonly z: number; readonly heading: number },
	search: string
): ModelPreview {
	const held = pickPreviewAt(search);
	const count = pickPreviews(search);
	const on = pickPreviewOn(search);
	const bodies: { body: PreviewBody; x: number; z: number }[] = [];
	const facing = start.heading + Math.PI;
	let file: PreviewFile | null = null;
	let disposed = false;
	const ready = preview
		.load(scene)
		.then((loaded) => {
			if (disposed) return loaded.dispose();
			file = loaded;
			const [s, c] = [Math.sin(start.heading), Math.cos(start.heading)];
			for (let n = 0; n < count; n++) {
				const inRow = Math.min(count, PLACE.row);
				const ahead =
					(on?.ahead ?? loaded.ahead ?? PLACE.ahead) + PLACE.apart * Math.floor(n / PLACE.row);
				const right =
					(on?.right ?? PLACE.right) + PLACE.apart * ((n % PLACE.row) - (inRow - 1) / 2);
				bodies.push({
					body: loaded.make(),
					x: start.x + s * ahead + c * right,
					z: start.z + c * ahead - s * right
				});
			}
		})
		.catch((error: unknown) => console.error(`${preview.label} could not load`, error));
	return {
		ready,
		meshes: () => bodies.flatMap(({ body }) => body.meshes),
		frame(clock) {
			if (!file) return;
			const { acts } = file;
			bodies.forEach(({ body, x, z }, n) => {
				// Each a little behind the last, so a crowd is not in step.
				const { act, k } =
					held && Object.hasOwn(acts, held.act) ? held : showing(acts, clock / 1000 - n * 1.7);
				const { ahead, turned } = body.pose(act, k);
				const gone = held ? 0 : ahead;
				body.root.position.set(x + Math.sin(facing) * gone, 0, z + Math.cos(facing) * gone);
				body.root.rotation.y = facing + (held ? 0 : turned);
			});
		},
		dispose() {
			disposed = true;
			for (const { body } of bodies) body.dispose();
			file?.dispose();
		}
	};
}
