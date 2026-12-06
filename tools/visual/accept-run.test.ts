import { describe, expect, it } from 'vitest';
import { pickRun, type ApiRun } from './accept-run';

const SHA = 'a'.repeat(40);
const ours = (over: Partial<ApiRun> = {}): ApiRun => ({
	id: 1,
	name: 'CI',
	head_sha: SHA,
	status: 'completed',
	head_repository: { full_name: 'baldie/Robotech' },
	...over
});

describe('pickRun (#113 review: accept only this commit, from this repo)', () => {
	it('takes the completed CI run of this exact commit in this repo', () => {
		expect(pickRun([ours({ id: 7 })], SHA)).toEqual({ ok: true, id: 7 });
	});

	it("refuses a fork's run, even for the same commit and branch name", () => {
		const fork = ours({ id: 9, head_repository: { full_name: 'mallory/Robotech' } });
		expect(pickRun([fork], SHA).ok).toBe(false);
	});

	it('refuses a run of another commit (an older push on the same branch)', () => {
		expect(pickRun([ours({ head_sha: 'b'.repeat(40) })], SHA).ok).toBe(false);
	});

	it('refuses while the run for this commit is still going', () => {
		const result = pickRun([ours({ status: 'in_progress' })], SHA);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.reason).toMatch(/not finished/);
	});

	it('ignores other workflows and takes the newest matching run', () => {
		const runs = [ours({ id: 3, name: 'Release' }), ours({ id: 5 }), ours({ id: 4 })];
		expect(pickRun(runs, SHA)).toEqual({ ok: true, id: 5 });
	});
});
