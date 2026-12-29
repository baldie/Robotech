import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { lazySound } from './lazySound';
import { assembleSoundWires, wireSounds } from './soundWires';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

describe('lazySound (#3721)', () => {
	it('does not load until asked, loads once, calls onReady, and returns the loaded sound', async () => {
		const sound = { warm: vi.fn(), play: vi.fn() };
		let resolveLoad!: (value: typeof sound) => void;
		const loader = vi.fn(
			() =>
				new Promise<typeof sound>((resolve) => {
					resolveLoad = resolve;
				})
		);
		const lazy = lazySound(loader, 'test sound unavailable', {
			onReady: (s) => s.warm()
		});

		expect(lazy.current).toBeNull();
		expect(loader).not.toHaveBeenCalled();

		// Multiple want() calls before resolution start only one import.
		expect(lazy.want()).toBeNull();
		expect(lazy.want()).toBeNull();
		const pending = lazy.load();
		expect(loader).toHaveBeenCalledTimes(1);

		resolveLoad(sound);
		expect(await pending).toBe(sound);
		expect(sound.warm).toHaveBeenCalledTimes(1);
		expect(lazy.current).toBe(sound);
		expect(lazy.want()).toBe(sound);
		expect(loader).toHaveBeenCalledTimes(1);
	});

	it('warns once on failure, resolves to null, and never retries', async () => {
		const boom = new Error('network down');
		const loader = vi.fn(() => Promise.reject(boom));
		const warn = vi.fn();
		const lazy = lazySound(loader, 'Boom sound unavailable:', { warn });

		expect(await lazy.load()).toBeNull();
		expect(lazy.current).toBeNull();
		expect(lazy.want()).toBeNull();
		expect(await lazy.load()).toBeNull();
		expect(loader).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith('Boom sound unavailable:', boom);
	});
});

describe('soundWires (#3721)', () => {
	const deps = {
		engine: {} as SoundWireDeps['engine'],
		search: '',
		onEarth: true,
		lowPower: () => false
	};

	it('assembles wires in sorted path order, ignores non-default modules, and picks up a made-up wire', () => {
		const order: string[] = [];
		const wires = assembleSoundWires(
			{
				'./zMadeUpAudio.wire.ts': {
					default: () => ({
						step: () => order.push('z:step'),
						frame: () => order.push('z:frame'),
						reset: () => order.push('z:reset')
					})
				},
				'./aFirstAudio.wire.ts': {
					default: () => ({
						step: () => order.push('a:step')
					})
				},
				'./namedOnlyAudio.wire.ts': {}
			},
			deps
		);
		expect(wires).toHaveLength(2);
		for (const w of wires) w.step?.({} as SoundStepCtx);
		for (const w of wires) w.frame?.({} as SoundFrameCtx);
		for (const w of wires) w.reset?.();
		expect(order).toEqual(['a:step', 'z:step', 'z:frame', 'z:reset']);
	});

	it('wires extra custom sound wires alongside the auto-discovered ones', () => {
		const calls: string[] = [];
		const all = wireSounds(deps, [
			{
				reset: () => calls.push('extra:reset')
			}
		]);
		all.reset();
		expect(calls).toEqual(['extra:reset']);
	});

	it('every *Audio.wire.ts file on disk loads its *Audio module dynamically (never statically into boot)', () => {
		const files = readdirSync(__dirname)
			.filter((f) => f.endsWith('Audio.wire.ts'))
			.sort();
		expect(files.length).toBeGreaterThanOrEqual(12);
		for (const file of files) {
			const src = readFileSync(join(__dirname, file), 'utf8');
			// Never imports soundWires (which globs these files).
			expect(src, file).not.toMatch(/from '\.\/soundWires(\.ts)?'/);
			// Must not statically value-import its *Audio.ts module (keeps audio chunks lazy).
			expect(src, file).not.toMatch(/^import\s+(?!type\b)[^;]*from '\.\/[A-Za-z]+Audio'/m);
			// Uses lazySound with dynamic import().
			expect(src, file).toMatch(/lazySound\(/);
			expect(src, file).toMatch(/import\('\.\/[A-Za-z]+Audio'\)/);
		}
	});
});
