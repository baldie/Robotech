import { readFileSync, statSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importClosure } from '../../../tools/ci/scope.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const ENTRY = 'src/core/net/server.worker.ts';

const read = (path: string): string | null => {
	try {
		const full = posix.join(ROOT, path);
		return statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
	} catch {
		return null;
	}
};

/** Every package a source imports a value from: `import x from 'pkg'`, `import('pkg')`. */
const PACKAGE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([@a-z][\w@/.:-]*)['"]/g;
const TYPE_ONLY = /\b(?:import|export)\s+type\s+[^'";=]*?\bfrom\s*['"]([@a-z][\w@/.:-]*)['"]/g;
function packages(source: string): string[] {
	const typed = new Set([...source.matchAll(TYPE_ONLY)].map((m) => m[1]!));
	return [...source.matchAll(PACKAGE)].map((m) => m[1]!).filter((p) => !typed.has(p));
}

describe('the package scan the worker check rests on', () => {
	it('finds value imports of a package in every form, and skips types and lookalikes', () => {
		const source = [
			"import { Scene } from '@babylonjs/core';",
			"export { x } from 'node:fs';",
			"import 'side-effect';",
			"const m = await import('lazy-pkg');",
			"import type { T } from 'types-only';",
			"import { y } from './near';",
			"type K = Pick<R, 'from' | 'node'>;"
		].join('\n');
		expect(packages(source).sort()).toEqual([
			'@babylonjs/core',
			'lazy-pkg',
			'node:fs',
			'side-effect'
		]);
	});
});

describe("the local server's worker (#835): it loads only core, never Babylon or the page", () => {
	// What the worker's bundle is made of: the files a value reaches it through.
	const closure = [...importClosure([ENTRY], read, true)];

	it('reaches the server, the latch and the step, so the walk follows real imports', () => {
		for (const f of ['src/core/net/server.ts', 'src/core/net/input.ts', 'src/core/run.ts'])
			expect(closure).toContain(f);
		expect(closure.length).toBeGreaterThan(20);
	});

	it('every file it loads is core, and none is a test', () => {
		const outside = closure.filter(
			(f) => !f.startsWith('src/core/') || /\.(test|checks)\.ts$/.test(f)
		);
		expect(outside).toEqual([]);
	});

	it('imports no package at all: no engine, no node module', () => {
		const used = closure.flatMap((f) => packages(read(f) ?? '').map((p) => `${f}: ${p}`));
		expect(used).toEqual([]);
	});
});
