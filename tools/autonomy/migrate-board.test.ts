import { describe, expect, it } from 'vitest';
import type { IssueSpec } from './board.ts';
import type { GhClient } from './gh.ts';
import { LABELS, type LabelDef } from './labels.ts';
import { ensureLabels, migrate } from './migrate-board.ts';

function fakeGh(existingLabels: string[] = []) {
	const labels = [...existingLabels];
	const issues: { number: number; body: string; labels: string[]; closed: boolean }[] = [];
	const calls = { createLabel: 0, createIssue: 0, setClosed: 0, updateIssue: 0 };
	const gh: GhClient = {
		listLabels: async () => [...labels],
		createLabel: async (l: LabelDef) => {
			calls.createLabel++;
			labels.push(l.name);
		},
		listIssues: async () => issues.map((i) => ({ ...i, labels: [...i.labels] })),
		createIssue: async (s: IssueSpec) => {
			calls.createIssue++;
			const number = issues.length + 1;
			issues.push({ number, body: s.body, labels: [...s.labels], closed: false });
			return number;
		},
		updateIssue: async (n: number, u: { body: string; labels: string[] }) => {
			calls.updateIssue++;
			issues[n - 1]!.body = u.body;
			issues[n - 1]!.labels = [...u.labels];
		},
		setClosed: async (n: number, closed: boolean) => {
			calls.setClosed++;
			issues[n - 1]!.closed = closed;
		}
	};
	return { gh, issues, calls };
}

const spec = (key: string, closed = false): IssueSpec => ({
	key,
	title: key,
	body: `body\n<!-- kanban-id: ${key} -->`,
	labels: ['task'],
	closed
});

describe('ensureLabels', () => {
	it('creates only the missing labels', async () => {
		const { gh, calls } = fakeGh(['task', 'bug']);
		const created = await ensureLabels(gh);
		expect(created).not.toContain('task');
		expect(created).not.toContain('bug');
		expect(calls.createLabel).toBe(LABELS.length - 2);
	});
});

describe('migrate', () => {
	it('changes nothing on a dry run', async () => {
		const { gh, calls } = fakeGh();
		const result = await migrate(gh, [spec('a'), spec('b', true)], { apply: false });
		expect(calls.createIssue).toBe(0);
		expect(calls.setClosed).toBe(0);
		expect(result).toEqual({ created: [], skipped: [], updated: [], wouldCreate: ['a', 'b'] });
	});

	it('creates one issue per spec and closes Done cards', async () => {
		const { gh, issues } = fakeGh();
		const result = await migrate(gh, [spec('a'), spec('b', true)], { apply: true });
		expect(result.created).toEqual([1, 2]);
		expect(issues.map((i) => i.closed)).toEqual([false, true]);
	});

	it('is idempotent: a second run creates nothing', async () => {
		const { gh, calls } = fakeGh();
		await migrate(gh, [spec('a'), spec('b', true)], { apply: true });
		const again = await migrate(gh, [spec('a'), spec('b', true)], { apply: true });
		expect(again.created).toEqual([]);
		expect(again.skipped).toEqual(['a', 'b']);
		expect(calls.createIssue).toBe(2);
	});

	it('does not mistake one key for a prefix of another', async () => {
		const { gh } = fakeGh();
		await migrate(gh, [spec('task-1-10')], { apply: true });
		const again = await migrate(gh, [spec('task-1-1')], { apply: true });
		expect(again.created).toEqual([2]);
	});

	it('sync rewrites stale issues to match the newest board', async () => {
		const { gh, issues, calls } = fakeGh();
		await migrate(gh, [spec('a'), spec('b')], { apply: true });
		const newer: IssueSpec[] = [
			{ ...spec('a'), body: `longer body\n<!-- kanban-id: a -->` },
			{ ...spec('b', true), labels: ['task'] }
		];
		issues[1]!.labels = ['task', 'in-progress'];
		const result = await migrate(gh, newer, { apply: true, sync: true });
		expect(result.updated).toEqual([1, 2]);
		expect(issues[0]!.body).toBe('longer body\n<!-- kanban-id: a -->');
		expect(issues[1]!.labels).toEqual(['task']);
		expect(issues[1]!.closed).toBe(true);
		expect(calls.createIssue).toBe(2);
	});

	it('sync leaves matching issues untouched', async () => {
		const { gh, calls } = fakeGh();
		await migrate(gh, [spec('a')], { apply: true });
		const result = await migrate(gh, [spec('a')], { apply: true, sync: true });
		expect(result.updated).toEqual([]);
		expect(calls.updateIssue).toBe(0);
	});

	it('without sync, a stale issue is only reported as skipped', async () => {
		const { gh, calls } = fakeGh();
		await migrate(gh, [spec('a')], { apply: true });
		await migrate(gh, [{ ...spec('a'), body: `x\n<!-- kanban-id: a -->` }], { apply: true });
		expect(calls.updateIssue).toBe(0);
	});
});
