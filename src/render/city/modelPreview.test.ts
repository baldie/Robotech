import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import {
	EXPERIMENTS,
	experimentSearch,
	experimentState,
	loadExperiments
} from '../../core/experiments';
import entry from './modelPreview.experiment';
import {
	createModelPreview,
	pickPreview,
	pickPreviewAt,
	pickPreviewOn,
	pickPreviewWith,
	pickPreviews,
	showing
} from './modelPreview';
import { SEAT_COLOURS } from '../../core/livery/colours';
import { PREVIEWS, type Preview } from './modelPreviews';

describe('Model preview (#3246)', () => {
	it('is one switch, off by default, with a choice for each model', () => {
		expect(entry.param).toBe('preview');
		expect(entry.options[0]).toEqual({ value: null, label: 'Off' });
		expect(entry.options.slice(1).map((o) => o.value)).toEqual(
			PREVIEWS.filter((p) => !p.unlisted).map((p) => p.word)
		);
		expect(new Set(PREVIEWS.map((p) => p.word)).size).toBe(PREVIEWS.length);
		expect(pickPreview('')).toBeNull();
		expect(pickPreview('?preview=off')).toBeNull();
		for (const p of PREVIEWS) expect(pickPreview(`?preview=${p.word}`)).toBe(p);
	});

	it('keeps the white and red Veritechs out of the menu until #4282: captures only (#4281)', () => {
		const unlisted = PREVIEWS.filter((p) => p.unlisted).map((p) => p.word);
		expect(unlisted).toHaveLength(2 * (1 + SEAT_COLOURS.length));
		expect(unlisted.every((w) => w.startsWith('vf1j'))).toBe(true);
		const offered = EXPERIMENTS.flatMap((e) => e.options.map((o) => o.value));
		expect(offered.filter((v) => v && unlisted.includes(v))).toEqual([]);
	});

	it('offers nobody who is not a player: an old link or pick of one is Off (#3392, Decision 0023)', () => {
		for (const word of ['rider', 'rook']) {
			expect(PREVIEWS.map((p) => p.word)).not.toContain(word);
			expect(pickPreview(`?preview=${word}`)).toBeNull();
			expect(experimentState(entry, `?preview=${word}`, {}).index).toBe(0);
			const store = { getItem: () => JSON.stringify({ preview: word }), setItem: () => undefined };
			const stored = loadExperiments(store);
			expect(stored).toEqual({});
			expect(experimentSearch('', stored)).toBe('');
			expect(pickPreview(experimentSearch('', { preview: word }))).toBeNull();
		}
		expect(PREVIEWS.find((p) => p.word === 'rand')?.label).toBe('Pale Cyclone armour');
		const read = EXPERIMENTS.flatMap((e) => [e.label, e.about, ...e.options.map((o) => o.label)]);
		expect(read.filter((text) => /\b(rand|rook)\b/i.test(text))).toEqual([]);
	});

	it('reads the capture words, and falls back on nonsense', () => {
		expect(pickPreviewAt('?previewat=walk,0.25')).toEqual({ act: 'walk', k: 0.25 });
		expect(pickPreviewAt('')).toBeNull();
		expect(pickPreviewAt('?previewat=walk,x')).toBeNull();
		expect(pickPreviewOn('?previewon=11,-3')).toEqual({ ahead: 11, right: -3 });
		expect(pickPreviewOn('?previewon=11')).toEqual({ ahead: 11, right: 0 });
		expect(['', '?previewon=x,1'].map(pickPreviewOn)).toEqual([null, null]);
		expect(pickPreviewWith('?previewwith=enforcer,1,-11')).toMatchObject([
			{ ahead: 1, right: -11 }
		]);
		expect(pickPreviewWith('?previewwith=royalblack,0,8;royalgreen,0,16')).toMatchObject([
			{ ahead: 0, right: 8 },
			{ ahead: 0, right: 16 }
		]);
		expect(['', '?previewwith=nobody,1'].map(pickPreviewWith)).toEqual([[], []]);
		expect(['', '?previews=6', '?previews=999', '?previews=a'].map(pickPreviews)).toEqual([
			1, 6, 24, 1
		]);
	});

	it('plays each act in turn, for as long as you watch', () => {
		const acts = { stand: 1, walk: 3 };
		expect(showing(acts, 0.5)).toEqual({ act: 'stand', k: 0.5 });
		expect(showing(acts, 2.5)).toEqual({ act: 'walk', k: 0.5 });
		expect(showing(acts, 4.5)).toEqual({ act: 'stand', k: 0.5 });
		expect(showing(acts, -0.5)).toMatchObject({ act: 'walk' });
	});

	it('stands ahead of the start, facing it, walks toward it, and leaves nothing behind', async () => {
		const scene = new Scene(new NullEngine());
		const before = scene.getNodes().length;
		const said: string[] = [];
		const fake: Preview = {
			word: 'x',
			label: 'X',
			load: async () => ({
				acts: { stand: 1, walk: 1 },
				poses: [],
				make() {
					const root = new TransformNode('x', scene);
					return {
						root,
						meshes: [],
						pose(act, k) {
							said.push(act);
							return { ahead: act === 'walk' ? 5 * k : 0, turned: 0 };
						},
						dispose: () => root.dispose()
					};
				},
				dispose: () => undefined
			})
		};
		const show = createModelPreview(scene, fake, { x: 10, z: 20, heading: Math.PI / 2 }, '');
		show.frame(0);
		await show.ready;
		const root = scene.getTransformNodeByName('x')!;
		show.frame(0);
		const far = root.position.x - 10;
		expect(far).toBeGreaterThan(8);
		expect(root.position.z).toBeCloseTo(20);
		expect(Math.sin(root.rotation.y)).toBeCloseTo(-1);
		show.frame(1999);
		expect(root.position.x - 10).toBeCloseTo(far - 5, 1);
		expect(said).toEqual(['stand', 'walk']);
		show.dispose();
		expect(scene.getNodes()).toHaveLength(before);
	});

	it('stands a companion beside the preview when asked, and disposes both', async () => {
		const scene = new Scene(new NullEngine());
		const before = scene.getNodes().length;
		const companion = (): Preview['load'] => async () => ({
			acts: { parked: 1 },
			poses: [],
			make() {
				const root = new TransformNode('alpha', scene);
				return {
					root,
					meshes: [],
					pose: () => ({ ahead: 0, turned: 0 }),
					dispose: () => root.dispose()
				};
			},
			dispose: () => undefined
		});
		const fake: Preview = {
			word: 'beta',
			label: 'Beta',
			load: async () => ({
				acts: { parked: 1 },
				poses: [],
				ahead: 22,
				beside: { preview: companion(), ahead: 0, right: -15 },
				make() {
					const root = new TransformNode('beta', scene);
					return {
						root,
						meshes: [],
						pose: () => ({ ahead: 0, turned: 0 }),
						dispose: () => root.dispose()
					};
				},
				dispose: () => undefined
			})
		};
		const show = createModelPreview(scene, fake, { x: 0, z: 0, heading: Math.PI / 2 }, '');
		await show.ready;
		show.frame(0);
		const betaRoot = scene.getTransformNodeByName('beta')!;
		const alphaRoot = scene.getTransformNodeByName('alpha')!;
		expect(betaRoot.position.x).toBeCloseTo(22);
		expect(betaRoot.position.z).toBeCloseTo(0);
		expect(alphaRoot.position.x).toBeCloseTo(22);
		expect(alphaRoot.position.z).toBeCloseTo(15);
		show.dispose();
		expect(scene.getNodes()).toHaveLength(before);
	});
});
