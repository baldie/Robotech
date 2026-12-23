import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildInfo } from '../../src/core/build/builds';
import { bakedBuild } from '../build-info-plugin';
import { bootChunkGuard } from './boot-chunk-plugin';
import {
	BAKED_BUILD,
	BOOT_ROOTS,
	bootChunks,
	isMultiplayer,
	judgeBoot,
	makeBootBudget,
	measureBoot,
	staticClosure,
	staticImports,
	type BuiltChunk
} from './bootChunk';

/** A built chunk with only what the guard reads. */
const chunk = (fileName: string, over: Partial<BuiltChunk> = {}): BuiltChunk => ({
	fileName,
	isEntry: false,
	facadeModuleId: null,
	imports: [],
	moduleIds: [],
	code: '',
	...over
});

/** The page as Vite builds it: index's entry imports `boot`'s chunk; main is dynamic, mp further still. */
const BUILT: BuiltChunk[] = [
	chunk('bundle/index.js', {
		isEntry: true,
		facadeModuleId: '/repo/src/boot.ts',
		imports: ['bundle/catcher.js'],
		moduleIds: ['/repo/src/boot.ts'],
		code: 'abcd'
	}),
	chunk('bundle/catcher.js', { moduleIds: ['/repo/src/ui/crash/catcher.ts'], code: 'ef' }),
	chunk('bundle/main.js', {
		facadeModuleId: '/repo/src/main.ts',
		imports: ['bundle/scene.js'],
		moduleIds: ['/repo/src/main.ts', '/repo/src/core/net/mpTabs.ts'],
		code: 'ghijklmnop'
	}),
	chunk('bundle/scene.js', { moduleIds: ['/repo/src/render/scene.ts'], code: 'qrs' }),
	chunk('bundle/tabs.js', {
		facadeModuleId: '/repo/src/render/mp/tabs.ts',
		imports: ['bundle/scene.js'],
		moduleIds: ['/repo/src/render/mp/tabs.ts', '/repo/src/core/net/mp/room.ts'],
		code: 'x'.repeat(500)
	})
];

describe('the boot-chunk guard: no multiplayer code in the first load (#1559, spec section 10)', () => {
	it('knows multiplayer modules from single player ones', () => {
		const ids = [
			'src/core/net/mp/room.ts',
			'/repo/src/render/mp/tabs.ts',
			'C:\\repo\\src\\core\\net\\mp\\client.ts',
			'src/server/host.ts',
			'src/ui/multiplayer/list.ts',
			'src/core/net/mpTabs.ts',
			'src/core/net/server.ts',
			'src/core/net/messages.ts',
			'src/render/scene.ts'
		];
		expect(ids.map(isMultiplayer)).toEqual([
			true,
			true,
			true,
			true,
			true,
			false,
			false,
			false,
			false
		]);
	});

	it('reads the value imports of a source file, not its types or its dynamic imports', () => {
		const source = [
			"import { a } from './a';",
			"import type { B } from './b';",
			'import {',
			'\tc,',
			'\td',
			"} from '../c';",
			"import './side';",
			"export { e } from './e';",
			"export type { F } from './f';",
			"export * from './g';",
			"import * as h from './h';",
			"import i, { j } from './i';",
			"import { k } from '@babylonjs/core';",
			"const l = () => import('./l');",
			"// import { m } from './m';",
			"/* import { n } from './n'; */"
		].join('\n');
		expect(staticImports(source)).toEqual(['./a', '../c', './side', './e', './g', './h', './i']);
	});

	it('walks the static imports from an entry, resolving files and folders, not dynamic imports', () => {
		const files: Record<string, string> = {
			'src/main.ts': "import { x } from './x';\nimport './dir';\nvoid import('./mp/late');",
			'src/x.ts': "import { y } from './y.ts';\nimport css from './x.css';",
			'src/y.ts': "import { x } from './x';",
			'src/dir/index.ts': "export * from '../z';",
			'src/z.ts': '',
			'src/mp/late.ts': "import { x } from '../x';"
		};
		const read = (p: string) => files[p] ?? null;
		expect(staticClosure('src/main.ts', read).sort()).toEqual(
			['src/main.ts', 'src/x.ts', 'src/y.ts', 'src/x.css', 'src/dir/index.ts', 'src/z.ts'].sort()
		);
	});

	it('the real boot, walked from the source, holds the switch and no multiplayer module', () => {
		const read = (p: string) => {
			try {
				return readFileSync(p, 'utf8');
			} catch {
				return null;
			}
		};
		const boot = new Set(BOOT_ROOTS.flatMap((root) => staticClosure(root, read)));
		expect(boot.has('src/core/net/mpGhosts.ts')).toBe(true);
		expect(boot.has('src/ui/crash/catcher.ts')).toBe(true);
		expect([...boot].filter(isMultiplayer)).toEqual([]);
	});

	it("takes the entry, main's chunk and their static imports as the boot, not a chunk only a dynamic import reaches", () => {
		expect(bootChunks(BUILT).map((c) => c.fileName)).toEqual([
			'bundle/index.js',
			'bundle/catcher.js',
			'bundle/main.js',
			'bundle/scene.js'
		]);
	});

	it('measures the boot: its bytes, and the multiplayer modules in it', () => {
		expect(measureBoot(BUILT)).toEqual({ bytes: 19, multiplayer: [] });
		const leaked = BUILT.map((c) =>
			c.fileName === 'bundle/scene.js'
				? { ...c, moduleIds: [...c.moduleIds, '/repo/src/core/net/mp/wire.ts'] }
				: c
		);
		expect(measureBoot(leaked).multiplayer).toEqual(['/repo/src/core/net/mp/wire.ts']);
	});

	it('a budget is today plus 10%, and a boot inside it with no multiplayer code passes', () => {
		expect(makeBootBudget({ bytes: 1000, multiplayer: [] })).toEqual({ bytes: 1100 });
		expect(judgeBoot({ bytes: 1100, multiplayer: [] }, { bytes: 1100 })).toEqual({
			ok: true,
			lines: []
		});
	});

	it('fails a boot over its budget, naming both numbers', () => {
		const v = judgeBoot({ bytes: 1101, multiplayer: [] }, { bytes: 1100 });
		expect(v.ok).toBe(false);
		expect(v.lines.join('\n')).toMatch(/1101 bytes, over its budget of 1100/);
	});

	it('fails a boot holding multiplayer code, naming the modules', () => {
		const v = judgeBoot({ bytes: 10, multiplayer: ['src/core/net/mp/room.ts'] }, { bytes: 1100 });
		expect(v.ok).toBe(false);
		expect(v.lines.join('\n')).toMatch(
			/Multiplayer code is in the boot chunk.*src\/core\/net\/mp\/room\.ts/
		);
	});

	it('the build fails when a multiplayer module lands in the boot, and passes when it does not', () => {
		const run = (chunks: BuiltChunk[]) => {
			const plugin = bootChunkGuard({ budget: { bytes: 1000 } });
			const hook = plugin.generateBundle as unknown as (
				this: { error(m: string): never; info(m: string): void },
				options: unknown,
				bundle: Record<string, unknown>
			) => void;
			const ctx = {
				error(m: string): never {
					throw new Error(m);
				},
				info() {}
			};
			const bundle = Object.fromEntries(chunks.map((c) => [c.fileName, { type: 'chunk', ...c }]));
			hook.call(ctx, {}, bundle);
		};
		const leaked = BUILT.map((c) =>
			c.fileName === 'bundle/main.js' ? { ...c, imports: [...c.imports, 'bundle/tabs.js'] } : c
		);
		expect(() => run(leaked)).toThrow(/Multiplayer code is in the boot chunk/);
		expect(() => run(BUILT)).not.toThrow();
	});

	it('an update never sets the budget from a boot with multiplayer code in it', () => {
		const dir = mkdtempSync(join(tmpdir(), 'boot-budget-'));
		const file = join(dir, 'boot-chunk.json');
		const run = (chunks: BuiltChunk[]) => {
			const plugin = bootChunkGuard({ update: true, file });
			const hook = plugin.generateBundle as unknown as (
				this: { error(m: string): never; info(m: string): void },
				options: unknown,
				bundle: Record<string, unknown>
			) => void;
			const ctx = {
				error(m: string): never {
					throw new Error(m);
				},
				info() {}
			};
			hook.call(
				ctx,
				{},
				Object.fromEntries(chunks.map((c) => [c.fileName, { type: 'chunk', ...c }]))
			);
		};
		try {
			const leaked = BUILT.map((c) =>
				c.fileName === 'bundle/main.js' ? { ...c, imports: [...c.imports, 'bundle/tabs.js'] } : c
			);
			expect(() => run(leaked)).toThrow(/Multiplayer code is in the boot chunk/);
			expect(existsSync(file)).toBe(false);
			run(BUILT);
			expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ bytes: 21 });
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	describe('the baked build info is not counted (#2784)', () => {
		const info = (title: string) =>
			buildInfo(
				[
					{
						commit: 'abc1234',
						time: '2026-12-23T20:00:00+00:00',
						subject: 'Merge pull request #7 from baldie/issue-7',
						body: title,
						files: ['src/main.ts']
					}
				],
				7,
				5
			);
		/** The boot with the build baked in as the define writes it, then re-quoted as a minifier may. */
		const boot = (title: string, quote: '"' | '`', check = 'abcd') => {
			const baked = bakedBuild(info(title));
			const requoted =
				quote === '"'
					? baked
					: baked.replace(/^JSON\.parse\("(.*)"\)$/s, (_, body: string) => {
							return 'JSON.parse(`' + body.replace(/\\"/g, '"').replace(/`/g, '\\`') + '`)';
						});
			return [
				chunk('bundle/index.js', {
					isEntry: true,
					code: `${check};var a=${requoted};var b=${requoted};`
				})
			];
		};

		it('finds the info the define writes, in either quote, and nothing else', () => {
			for (const q of ['"', '`'] as const) {
				const code = boot('A title with "quotes", a `tick` and \\ a slash', q)[0]!.code;
				expect(code.match(BAKED_BUILD)).toHaveLength(2);
				expect(code.replace(BAKED_BUILD, '')).toBe('abcd;var a=;var b=;');
			}
		});

		it('two builds of the same code with different build info measure the same', () => {
			for (const q of ['"', '`'] as const) {
				const short = measureBoot(boot('Fix a thing (#7)', q));
				const long = measureBoot(
					boot('A far longer title for the same code, in this merge (#7) '.repeat(4), q)
				);
				expect(long.bytes).toBe(short.bytes);
				expect(short.bytes).toBe('abcd;var a=;var b=;'.length);
			}
		});

		it('real growth in the code still goes over the budget', () => {
			const budget = makeBootBudget(measureBoot(boot('Fix (#7)', '"')), 0);
			expect(judgeBoot(measureBoot(boot('Another title (#7)', '"')), budget).ok).toBe(true);
			expect(judgeBoot(measureBoot(boot('Fix (#7)', '"', 'abcdE')), budget).ok).toBe(false);
		});
	});
});
