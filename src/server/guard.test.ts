// What the server may load, and how it is started (#1799, spec sections 4.8 and 10, written first).
import { readFileSync, statSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importClosure } from '../../tools/ci/scope.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (path: string): string | null => {
	try {
		const full = posix.join(ROOT, path);
		return statSync(full).isFile() ? readFileSync(full, 'utf8') : null;
	} catch {
		return null;
	}
};

describe('the server stays a server (#1799)', () => {
	it("the server's entry imports nothing from render, ui or Babylon, and only core besides itself", () => {
		const closure = [...importClosure(['src/server/main.ts'], read, true)];
		expect(closure).toContain('src/server/host.ts');
		expect(closure).toContain('src/core/net/mp/room.ts');
		expect(closure.filter((f) => !/^src\/(server|core)\//.test(f))).toEqual([]);
		const packages = closure.flatMap((f) =>
			[...(read(f) ?? '').matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([@a-z][^']*)'/gm)]
				.map((m) => m[1]!)
				.filter((p) => !p.startsWith('node:'))
				.map((p) => `${f}: ${p}`)
		);
		expect(packages).toEqual(['src/server/host.ts: ws']);
	});

	it('npm run mp:server starts it, on the pinned port (never --port)', () => {
		const pkg = JSON.parse(read('package.json')!) as { scripts: Record<string, string> };
		expect(pkg.scripts['mp:server']).toBe('tsx src/server/main.ts');
		expect(read('src/server/main.ts')).toMatch(/MP_SERVER_PORT/);
	});

	it('the page reaches the server only through the tracer, behind mphost', () => {
		const main = read('src/main.ts')!;
		expect(main).toMatch(/startMpTabs\([^)]*pickMpHost\(search\)\)/);
		const tabs = read('src/render/mp/tabs.ts')!;
		expect(tabs).toMatch(/socketLink/);
		expect(tabs).toMatch(/hostLine/);
	});
});
