import { afterEach, describe, expect, it, vi } from 'vitest';
import { countArrivals } from './arrivals';

afterEach(() => vi.unstubAllGlobals());

describe('countArrivals (#3010)', () => {
	it('changes as files land, stands still when none do, and never stalls while the page is hidden', () => {
		let land: (n: number) => void = () => {};
		const page = { hidden: false };
		let watching = true;
		vi.stubGlobal('document', page);
		vi.stubGlobal(
			'PerformanceObserver',
			class {
				constructor(heard: (list: { getEntries(): unknown[] }) => void) {
					land = (n) => heard({ getEntries: () => Array(n).fill({}) });
				}
				observe() {}
				disconnect() {
					watching = false;
				}
			}
		);
		const arrivals = countArrivals();
		const before = arrivals.count();
		expect(arrivals.count()).toBe(before);
		land(2);
		const after = arrivals.count();
		expect(after).not.toBe(before);
		expect(arrivals.count()).toBe(after);
		page.hidden = true;
		expect(arrivals.count(), 'a hidden page draws nothing: no stall').not.toBe(arrivals.count());
		arrivals.stop();
		expect(watching).toBe(false);
	});
});
