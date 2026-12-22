import { describe, expect, it, vi } from 'vitest';
import { createGuardianLoad } from './load';

describe('loading Guardian for the arrival (#302)', () => {
	it('fetches nothing until asked: a space-only run never pays for it', () => {
		const load = vi.fn(async () => 'guardian');
		const guardian = createGuardianLoad(load, () => {});
		expect(load).not.toHaveBeenCalled();
		expect(guardian.ready).toBeNull();
	});

	it('fetches once, however often it is asked, and holds what it got', async () => {
		const load = vi.fn(async () => 'guardian');
		const guardian = createGuardianLoad(load, () => {});
		const [a, b] = await Promise.all([guardian.start(), guardian.start()]);
		expect(a).toBe('guardian');
		expect(b).toBe('guardian');
		expect(await guardian.start()).toBe('guardian');
		expect(load).toHaveBeenCalledTimes(1);
		expect(guardian.ready).toBe('guardian');
	});

	it('never rejects: a failed fetch is logged, the city plays without it, and the next arrival tries again', async () => {
		const log = vi.fn();
		let fail = true;
		const load = vi.fn(async () => {
			if (fail) throw new Error('offline');
			return 'guardian';
		});
		const guardian = createGuardianLoad(load, log);
		expect(await guardian.start()).toBeNull();
		expect(log).toHaveBeenCalledTimes(1);
		expect(guardian.ready).toBeNull();
		fail = false;
		expect(await guardian.start()).toBe('guardian');
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('is nothing at all with ?guardian=off (no loader)', async () => {
		const guardian = createGuardianLoad<string>(null, () => {});
		expect(await guardian.start()).toBeNull();
		expect(guardian.ready).toBeNull();
	});
});
