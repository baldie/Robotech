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
 * `?previewon=<ahead>,<right>` stands it there from the start (m), beside something else;
 * `?previewwith=<word>,<ahead>,<right>` stands another of them that far from it, for size (#3427),
 * and more with a `;` between (#4359).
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

export function pickPreviewWith(search: string): readonly NonNullable<PreviewFile['beside']>[] {
	return word(search, 'previewwith')
		.split(';')
		.flatMap((one) => {
			const [name, ahead = 0, right = 0] = one.split(',');
			const [on, across] = [Number(ahead), Number(right)];
			const other = PREVIEWS.find((p) => p.word === name);
			return other && Number.isFinite(on) && Number.isFinite(across)
				? [{ preview: other.load, ahead: on, right: across }]
				: [];
		});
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
	const bodies: { body: PreviewBody; acts: PreviewFile['acts']; x: number; z: number }[] = [];
	const facing = start.heading + Math.PI;
	const files: PreviewFile[] = [];
	let disposed = false;
	const ready = preview
		.load(scene)
		.then(async (loaded) => {
			if (disposed) return loaded.dispose();
			files.push(loaded);
			const [s, c] = [Math.sin(start.heading), Math.cos(start.heading)];
			const place = (ahead: number, right: number) => ({
				x: start.x + s * ahead + c * right,
				z: start.z + c * ahead - s * right
			});
			const baseAhead = on?.ahead ?? loaded.ahead ?? PLACE.ahead;
			const baseRight = on?.right ?? PLACE.right;
			for (let n = 0; n < count; n++) {
				const inRow = Math.min(count, PLACE.row);
				const ahead = baseAhead + PLACE.apart * Math.floor(n / PLACE.row);
				const right = baseRight + PLACE.apart * ((n % PLACE.row) - (inRow - 1) / 2);
				bodies.push({ body: loaded.make(), acts: loaded.acts, ...place(ahead, right) });
			}
			const asked = pickPreviewWith(search);
			const others = asked.length ? asked : loaded.beside ? [loaded.beside] : [];
			for (const beside of count === 1 ? others : []) {
				const companion = await beside.preview(scene);
				if (disposed) return companion.dispose();
				files.push(companion);
				bodies.push({
					body: companion.make(),
					acts: companion.acts,
					...place(baseAhead + beside.ahead, baseRight + beside.right)
				});
			}
		})
		.catch((error: unknown) => console.error(`${preview.label} could not load`, error));
	return {
		ready,
		meshes: () => bodies.flatMap(({ body }) => body.meshes),
		frame(clock) {
			if (!files.length) return;
			bodies.forEach(({ body, acts, x, z }, n) => {
				// Each a little behind the last in a crowd; a companion beside it stays in step.
				const offset = count > 1 ? n * 1.7 : 0;
				const { act, k } =
					held && Object.hasOwn(acts, held.act) ? held : showing(acts, clock / 1000 - offset);
				const { ahead, turned, up = 0 } = body.pose(act, k);
				const gone = held ? 0 : ahead;
				body.root.position.set(x + Math.sin(facing) * gone, up, z + Math.cos(facing) * gone);
				body.root.rotation.y = facing + (held ? 0 : turned);
			});
		},
		dispose() {
			disposed = true;
			for (const { body } of bodies) body.dispose();
			for (const f of files) f.dispose();
		}
	};
}
