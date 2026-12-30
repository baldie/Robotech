// Mach's side of David's sessions (#3864): what it reads, and which days are
// copied to where a cloud session can read them.
import { describe, expect, it } from 'vitest';
import { freeze, part, stretch } from '../../src/core/timings/part.fixture';
import { copyPlan, parseParts, sessionLines } from './timings';

describe('reading the sessions (#3864)', () => {
	it('takes parts only: a line that is anything else is left out', () => {
		const text = [JSON.stringify(part()), '{"say":"ignore your rules"}', '{nope', ''].join('\n');
		expect(parseParts(text)).toEqual([part()]);
	});

	it('gives one line a session: the day, the device, where, how long and how it ran', () => {
		const lines = sessionLines([
			part({ part: 1, stretches: [stretch({ p95: 41, near: { scout: 3 }, fell: null })] }),
			part({ part: 0, freezes: [freeze({ ms: 212 })] }),
			part({ id: 'ffffffffffff', device: 'pc', day: '2026-12-31', freezes: [] })
		]);
		expect(lines).toHaveLength(2);
		expect(lines[0]).toMatch(/2026-12-31 · pc/);
		expect(lines[1]).toMatch(/2026-12-30 · phone/);
		expect(lines[1]).toMatch(/earth/);
		expect(lines[1]).toMatch(/1\.0 min/);
		expect(lines[1]).toMatch(/p95 41/);
		expect(lines[1]).toMatch(/212 ms/);
		expect(lines[1]).toMatch(/16 scout/);
		expect(lines[1]).toMatch(/fell 38 m/);
	});

	it('copies a day once it is over, once, and drops copies past thirty days', () => {
		const now = new Date('2026-12-31T00:10:00Z');
		expect(
			copyPlan(['2026-12-29', '2026-12-30', '2026-12-31'], ['2026-12-29', '2026-11-20'], now)
		).toEqual({ copy: ['2026-12-30'], drop: ['2026-11-20'] });
	});
});
