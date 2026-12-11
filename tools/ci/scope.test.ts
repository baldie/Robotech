import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importClosure, repoScope, scopeFor, type Scope } from './scope.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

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

	it('survives an import it cannot resolve', () => {
		const read = reader({ 'src/a.ts': "import './gone';" });
		expect([...importClosure(['src/a.ts'], read)]).toEqual(['src/a.ts']);
	});
});

describe('scopeFor', () => {
	const closures = {
		visual: new Set(['src/main.ts', 'tools/credits-plugin.ts', 'tools/flagship/hull.ts']),
		assets: new Set(['tools/assets/run.ts', 'src/render/earth/files.ts'])
	};
	const scope = (files: string[]): Scope => scopeFor(files, closures);

	it('skips both for prose, tests and agent tooling', () => {
		expect(
			scope([
				'CLAUDE.md',
				'docs/superpowers/specs/x.md',
				'Taste.md',
				'src/core/run.test.ts',
				'src/core/city/interior.sweep.test.ts',
				'src/core/city/interior.checks.ts',
				'tools/autonomy/nudge.ts',
				'.github/workflows/nudge.yml'
			])
		).toEqual({ visual: false, assets: false });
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
			'CREDITS.md',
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
			expect(scope([f]), f).toEqual({ visual: true, assets: true });
	});

	it('runs everything when it cannot tell what changed', () => {
		expect(scope([])).toEqual({ visual: true, assets: true });
	});
});

describe('repoScope', () => {
	it('finds the game and the pipeline in this repo', () => {
		const s = repoScope(ROOT);
		// src reaches into tools: a tools file the game imports is a game file.
		expect(s.visual.has('tools/credits-plugin.ts')).toBe(true);
		expect(s.visual.has('src/main.ts')).toBe(true);
		expect(s.assets.has('tools/assets/run.ts')).toBe(true);
		const fromSrc = [...s.assets].filter((f) => f.startsWith('src/'));
		expect(fromSrc.length).toBeGreaterThan(0);
	});

	it('counts a .bake test outside tools/assets, and what it imports, as the asset tier (#814)', () => {
		const s = repoScope(ROOT);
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
