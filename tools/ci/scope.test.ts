import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { importClosure, pixelInert, repoScope, scopeFor, type Scope } from './scope.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** This repo's closures, read once: walking the tree is the slow part. */
let repo: ReturnType<typeof repoScope> | undefined;
const thisRepo = () => (repo ??= repoScope(ROOT));

// Walk the tree in a hook with its own timeout, not inside whichever test runs
// first: under a loaded ci:fast that one test timed out (#1356). The walk is
// under a second idle; two minutes covers a machine running every suite at once.
beforeAll(() => void thisRepo(), 120_000);

/** A fake tree: path -> source. */
function reader(files: Record<string, string>) {
	return (path: string): string | null => files[path] ?? null;
}

describe('importClosure', () => {
	it('follows relative imports, with or without an extension, and stops at packages', () => {
		const read = reader({
			'src/a.ts': "import { b } from './b';\nimport x from '@babylonjs/core';",
			'src/b.ts': "export * from '../tools/c.ts';",
			'tools/c.ts': "const d = await import('./d.js');",
			'tools/d.ts': "import './e';",
			'tools/e/index.ts': "import raw from './shader.glsl?raw';",
			'tools/e/shader.glsl': 'void main() {}'
		});
		expect([...importClosure(['src/a.ts'], read)].sort()).toEqual([
			'src/a.ts',
			'src/b.ts',
			'tools/c.ts',
			'tools/d.ts',
			'tools/e/index.ts',
			'tools/e/shader.glsl'
		]);
	});

	it('with values, skips imports only types cross', () => {
		const read = reader({
			'src/a.ts': [
				"import type { T } from './t';",
				"export type { U } from './u';",
				"import { type V, v } from './v';",
				"import type { W } from './w';",
				"import { w } from './w';"
			].join('\n'),
			'src/t.ts': '',
			'src/u.ts': '',
			'src/v.ts': '',
			'src/w.ts': ''
		});
		expect([...importClosure(['src/a.ts'], read, true)].sort()).toEqual([
			'src/a.ts',
			'src/v.ts',
			'src/w.ts'
		]);
		expect(importClosure(['src/a.ts'], read).size).toBe(5);
	});

	it('survives an import it cannot resolve', () => {
		const read = reader({ 'src/a.ts': "import './gone';" });
		expect([...importClosure(['src/a.ts'], read)]).toEqual(['src/a.ts']);
	});
});

const EVERYTHING: Scope = { visual: true, assets: true, code: true, sweeps: 'all' };

describe('scopeFor', () => {
	const closures = {
		visual: new Set([
			'src/main.ts',
			'tools/credits-plugin.ts',
			'tools/flagship/hull.ts',
			'src/core/audio/overheat.ts',
			'src/core/audio/carAlarm.ts',
			'assets/audio/sfx/gun_barrel_overheat.ogg'
		]),
		assets: new Set(['tools/assets/run.ts', 'src/render/earth/files.ts']),
		pixels: new Set(['src/core/audio/carAlarm.ts']),
		sweeps: new Map([
			[
				'src/core/city/interior.sweep.test.ts',
				new Set(['src/core/city/interior.sweep.test.ts', 'src/core/city/interior.ts'])
			],
			['src/core/run.sweep.test.ts', new Set(['src/core/run.sweep.test.ts', 'src/core/run.ts'])]
		])
	};
	const scope = (files: string[]): Scope => scopeFor(files, closures);

	it('skips the slow tiers for prose, tests and agent tooling', () => {
		expect(
			scope([
				'CLAUDE.md',
				'docs/superpowers/specs/x.md',
				'Taste.md',
				'src/core/run.test.ts',
				'src/core/city/interior.checks.ts',
				'tools/autonomy/nudge.ts',
				'.github/workflows/nudge.yml'
			])
		).toEqual({ visual: false, assets: false, code: true, sweeps: [] });
	});

	it('runs format and lint only for a docs-only change', () => {
		expect(scope(['CutList.md', 'docs/ci/x.md', 'Decisions/0001-x.md', 'Taste.md'])).toEqual({
			visual: false,
			assets: false,
			code: false,
			sweeps: []
		});
		// Shipped prose is code: the build serves CREDITS.md, the pipeline copies assets' readmes.
		for (const f of ['CREDITS.md', 'assets/source/x/README.md', 'src/x.md', 'public/a.md'])
			expect(scope([f]).code, f).toBe(true);
	});

	it('never runs the visual check for a pixel-inert file: the shots are silent', () => {
		for (const f of [
			'src/core/audio/overheat.ts',
			'assets/audio/sfx/gun_barrel_overheat.ogg',
			'public/audio/x.ogg',
			'tools/audio/sfx-loops.ts',
			'tools/release/audio-check.ts',
			'CREDITS.md',
			'tools/autonomy/game-card.ts',
			'src/core/city/interior.sweep.test.ts'
		])
			expect(scope([f]).visual, f).toBe(false);
		// Unless drawing code reads it (the car alarm times the hazard lamps).
		expect(scope(['src/core/audio/carAlarm.ts']).visual).toBe(true);
	});

	it('runs only the sweeps whose imports hold a changed file', () => {
		expect(scope(['src/core/city/interior.ts']).sweeps).toEqual([
			'src/core/city/interior.sweep.test.ts'
		]);
		expect(scope(['src/core/run.sweep.test.ts', 'src/core/city/interior.ts']).sweeps).toEqual([
			'src/core/city/interior.sweep.test.ts',
			'src/core/run.sweep.test.ts'
		]);
		expect(scope(['src/render/scene.ts']).sweeps).toEqual([]);
		for (const f of ['package-lock.json', 'tsconfig.json', 'vitest.config.ts', 'tools/vitest.mjs'])
			expect(scope([f]).sweeps, f).toBe('all');
	});

	it('runs the visual check for anything the built game is made of', () => {
		for (const f of [
			'src/core/run.ts',
			'src/render/sky/stars.glsl',
			'public/favicon.svg',
			'index.html',
			'vite.config.ts',
			'package-lock.json',
			'tsconfig.json',
			'tools/credits-plugin.ts',
			'tools/flagship/hull.ts',
			'tools/visual/shots.ts',
			'tools/release/boot-check.ts'
		])
			expect(scope([f]).visual, f).toBe(true);
	});

	it('runs the asset tier for the pipeline, its inputs and outputs, and what it imports', () => {
		for (const f of [
			'tools/assets/stages.ts',
			'tools/assets/run.bake.test.ts',
			'assets/source/veritech/scene.gltf',
			'public/assets/manifest.json',
			'public/decoders/draco_decoder.wasm',
			'src/render/earth/files.ts',
			'package.json',
			'vitest.config.ts'
		])
			expect(scope([f]).assets, f).toBe(true);
		expect(scope(['src/core/run.ts']).assets).toBe(false);
	});

	it('runs everything when the gate itself changes', () => {
		for (const f of ['.github/workflows/ci.yml', 'tools/ci/scope.ts'])
			expect(scope([f]), f).toEqual(EVERYTHING);
	});

	it('runs everything when it cannot tell what changed', () => {
		expect(scope([])).toEqual(EVERYTHING);
	});
});

describe('repoScope', () => {
	it('finds the game and the pipeline in this repo', () => {
		const s = thisRepo();
		// src reaches into tools: a tools file the game imports is a game file.
		expect(s.visual.has('tools/credits-plugin.ts')).toBe(true);
		expect(s.visual.has('src/main.ts')).toBe(true);
		expect(s.assets.has('tools/assets/run.ts')).toBe(true);
		const fromSrc = [...s.assets].filter((f) => f.startsWith('src/'));
		expect(fromSrc.length).toBeGreaterThan(0);
	});

	it('counts a .bake test outside tools/assets, and what it imports, as the asset tier (#814)', () => {
		const s = thisRepo();
		for (const f of [
			'src/render/earth/looks.bake.test.ts',
			'src/render/earth/opening.checks.ts',
			'tools/audio/sfx-loops.bake.test.ts',
			'src/core/audio/catapult.ts',
			'tools/flagship/generate.bake.test.ts',
			'tools/flagship/generate.ts'
		])
			expect(s.assets.has(f), f).toBe(true);
		// A plain test is still no part of it.
		expect(s.assets.has('src/render/earth/looks.test.ts')).toBe(false);
	});
});

describe('real past pull requests (#1118)', () => {
	const city = (s: Scope) =>
		s.sweeps === 'all' ? [] : s.sweeps.filter((f) => f.startsWith('src/core/city/'));
	const cases: { pr: string; files: string[]; check: (s: Scope) => void }[] = [
		{
			pr: '#1106 the overheat WAV: audio, so no visual and no city sweep',
			files: [
				'CREDITS.md',
				'assets/audio/sfx/gun_barrel_overheat.m4a',
				'assets/audio/sfx/gun_barrel_overheat.ogg',
				'assets/audio/sfx/gun_barrel_overheat.wav',
				'src/core/audio/overheat.ts',
				'tools/audio/sfx-loops.ts'
			],
			check: (s) => {
				expect(s.visual).toBe(false);
				// The SFX bake test re-encodes the clip: the asset tier still runs.
				expect(s.assets).toBe(true);
				expect(s.code).toBe(true);
				expect(s.sweeps).not.toBe('all');
				expect(city(s)).toEqual([]);
			}
		},
		{
			pr: '#1073 CutList only: format and lint',
			files: ['CutList.md'],
			check: (s) => expect(s).toEqual({ visual: false, assets: false, code: false, sweeps: [] })
		},
		{
			pr: '#1079 Japanese road surfaces: city layout, so visual and the city sweeps',
			files: [
				'CutList.md',
				'Taste.md',
				'src/core/city/layout.ts',
				'src/core/city/roadMarks.checks.ts',
				'src/core/city/roadMarks.sweep.test.ts',
				'src/core/city/roadMarks.ts',
				'src/render/city/roadPaint.ts',
				'tools/visual/shots.ts'
			],
			check: (s) => {
				expect(s.visual).toBe(true);
				expect(s.sweeps).not.toBe('all');
				expect(s.sweeps).toContain('src/core/city/roadMarks.sweep.test.ts');
				expect(city(s).length).toBeGreaterThan(5);
			}
		},
		{
			pr: '#833 a deps bump (package.json): everything',
			files: ['package.json', 'src/core/perf.ts', 'src/render/scene.ts'],
			check: (s) => expect(s).toEqual(EVERYTHING)
		}
	];
	for (const c of cases) it(c.pr, () => c.check(scopeFor(c.files, thisRepo())));
});

describe('pixel-inert files in this repo', () => {
	it('takes out the audio that drawing code reads', () => {
		for (const f of [
			// The hazard lamps blink with the alarm's clip and loop points (core/city/hazards).
			'src/core/audio/carAlarm.ts',
			'assets/audio/sfx/loops.json',
			// The cassette insert waits out the film clip (core/cassette/cassette).
			'src/core/audio/film.ts',
			// The menu's mute buttons are labelled from it (ui/music).
			'src/core/audio/mutePrefs.ts'
		])
			expect(pixelInert(f, thisRepo().pixels), f).toBe(false);
	});

	it('leaves the rest of the sound inert', () => {
		for (const f of [
			'src/core/audio/overheat.ts',
			'src/core/audio/shield.ts',
			'assets/audio/sfx/gun_barrel_overheat.ogg',
			'assets/audio/music/Battle Stations.ogg',
			'tools/audio/sfx-loops.ts'
		])
			expect(pixelInert(f, thisRepo().pixels), f).toBe(true);
	});

	it('maps every sweep to its imports', () => {
		expect(thisRepo().sweeps.size).toBeGreaterThan(40);
		const interior = thisRepo().sweeps.get('src/core/city/interior.sweep.test.ts');
		expect(interior?.has('src/core/city/interior.checks.ts')).toBe(true);
	});
});
