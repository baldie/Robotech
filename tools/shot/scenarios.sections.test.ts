// Shot scenarios, one file per scenario (#1810).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assembleScenarios, SCENARIO_FILES, SCENARIOS } from './scenarios';

/**
 * `SCENARIOS` as main held it the day it was split into files (#1810), in
 * `--list` order. Scenarios added since are not in it, and some may be gone;
 * every one still here must be unchanged and in the same order.
 */
const SECTIONED: Record<string, unknown> = JSON.parse(
	readFileSync(join(__dirname, 'scenarios.sectioned.json'), 'utf8')
);

const one = (name: string, order: number) => ({
	order,
	default: { [name]: { about: name, query: 'intro=0', frame: 1 } }
});

describe('SCENARIOS from its files (#1810)', () => {
	it('keeps the scenarios main held when it was split, unchanged and in --list order', () => {
		const now = JSON.parse(JSON.stringify(SCENARIOS)) as Record<string, unknown>;
		const before = Object.entries(SECTIONED).filter(([name]) => name in now);
		const common = new Set(before.map(([name]) => name));
		expect(Object.entries(now).filter(([name]) => common.has(name))).toEqual(before);
	});

	it('orders the files by `order`, then name, however they were found', () => {
		const names = (files: Parameters<typeof assembleScenarios>[0]) =>
			Object.keys(assembleScenarios(files));
		const files = {
			'z.scenario.ts': one('z', 20),
			'y.scenario.ts': one('y', 20),
			'x.scenario.ts': one('x', 10)
		};
		expect(names(files)).toEqual(['x', 'y', 'z']);
		expect(names(Object.fromEntries(Object.entries(files).reverse()))).toEqual(['x', 'y', 'z']);
	});

	it('refuses two scenarios with one name', () => {
		expect(() =>
			assembleScenarios({ 'a.scenario.ts': one('spawn', 10), 'b.scenario.ts': one('spawn', 20) })
		).toThrow(/'spawn' is in both a\.scenario\.ts and b\.scenario\.ts/);
	});

	it('every file says its order and holds at least one scenario', () => {
		expect(SCENARIO_FILES.length).toBeGreaterThan(0);
		for (const f of SCENARIO_FILES) {
			const src = readFileSync(join(__dirname, 'scenarios', f), 'utf8');
			expect(src, f).toMatch(/^export const order = -?\d+(\.\d+)?;$/m);
			expect(src, f).toMatch(/^export default /m);
		}
	});
});
