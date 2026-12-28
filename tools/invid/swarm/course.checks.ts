// What the sweep of each mode holds the course to (#3510). A file a mode, so that CI's shards share them out.
import { expect, it } from 'vitest';
import { lineOf, planned, runCourse, type Mode } from './course';
import { seedsOf } from './protocol';
import { groundOf, siteFor, stage } from './scenarios';

export function courseOf(mode: Mode) {
	const cases = planned();

	it('is played whole, meets all it has to, and breaks nothing', () => {
		const { results, failures } = runCourse(cases, [mode]);
		expect(failures.map(lineOf).join('\n')).toBe('');
		expect(results.map((r) => r.outcome)).toEqual(results.map(() => 'played'));
	}, 180_000);

	it('has the very cases the shipped Scouts have', () => {
		const seeds = seedsOf('development', { purpose: 'course' });
		for (const c of cases) {
			const g = groundOf(seeds.get(c.town)!);
			const { site } = siteFor(c, 'main', g);
			const [was, is] = (['shipped', mode] as const).map((m) => stage(c, 'main', site!, g.seed, m));
			const alike = { mind: null, orders: null };
			expect({ ...is, ...alike }, c.id).toEqual({ ...was, ...alike });
		}
	});
}
