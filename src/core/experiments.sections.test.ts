// The Experimental toggles, one file per feature (#1810).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assembleExperiments, toggle, type ExperimentFile } from './experimentEntry';
import { EXPERIMENTS } from './experiments';

/**
 * `EXPERIMENTS` as main held it the day it was split into files (#1810), in
 * menu order. Entries added since are not in it, and decided ones may be gone;
 * every one still here must be unchanged and in the same order.
 */
const SECTIONED: { param: string }[] = JSON.parse(
	readFileSync(join(__dirname, 'experiments.sectioned.json'), 'utf8')
);

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((f) => {
		const p = join(dir, f);
		if (statSync(p).isDirectory()) return files(p);
		return p.endsWith('.experiment.ts') ? [p] : [];
	});
}

const entry = (param: string) =>
	toggle({ param, on: 'on', label: param, about: param, issue: 1810, tag: 'view' });

describe('EXPERIMENTS from its files (#1810)', () => {
	it('keeps the entries main held when it was split, unchanged and in menu order', () => {
		const now = JSON.parse(JSON.stringify(EXPERIMENTS)) as { param: string }[];
		const kept = new Set(now.map((e) => e.param));
		const before = SECTIONED.filter((e) => kept.has(e.param));
		const common = new Set(before.map((e) => e.param));
		expect(now.filter((e) => common.has(e.param))).toEqual(before);
	});

	it('orders the files by `order`, then path, however they were found', () => {
		const a = { order: 20, default: entry('a') };
		const b = { order: 10, default: entry('b') };
		const c = { order: 20, default: entry('c') };
		const params = (files: Record<string, ExperimentFile>) =>
			assembleExperiments(files).map((e) => e.param);
		expect(
			params({ '/src/z.experiment.ts': c, '/src/y.experiment.ts': a, '/src/x.ts': b })
		).toEqual(['b', 'a', 'c']);
		expect(
			params({ '/src/x.ts': b, '/src/z.experiment.ts': c, '/src/y.experiment.ts': a })
		).toEqual(['b', 'a', 'c']);
	});

	it('refuses two entries with one URL word', () => {
		expect(() =>
			assembleExperiments({
				'/src/a.experiment.ts': { order: 10, default: entry('hazards') },
				'/src/b.experiment.ts': { order: 20, default: entry('hazards') }
			})
		).toThrow(/\?hazards= is in both \/src\/a\.experiment\.ts and \/src\/b\.experiment\.ts/);
		const params = EXPERIMENTS.map((e) => e.param);
		expect(new Set(params).size).toBe(params.length);
	});

	it('every experiment file imports experimentEntry, never the experiments.ts that gathers it', () => {
		const found = files(join(__dirname, '..'));
		expect(found.length).toBe(EXPERIMENTS.length);
		for (const path of found) {
			const src = readFileSync(path, 'utf8');
			expect(src, path).not.toMatch(/from '[./]*\/experiments(\.ts)?'/);
			expect(src, path).toMatch(/^export const order = -?\d+(\.\d+)?;$/m);
		}
	});
});
