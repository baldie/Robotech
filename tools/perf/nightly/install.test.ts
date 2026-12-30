// `npm run nightly:install` (#3865): the PowerShell it would run, read as text.
// Nothing here registers a task; David runs install himself.
import { describe, expect, it } from 'vitest';

import { TASK_NAME, installScript, uninstallScript } from './install.mjs';
import { davidsDay, unsaid } from './nights.ts';
import { parseMerges } from './builds.ts';
import type { Night } from './judge.ts';

const paths = {
	node: 'C:\\Program Files\\nodejs\\node.exe',
	vbs: "C:\\Users\\O'Neil\\Robotech\\tools\\latest\\hidden.vbs",
	script: "C:\\Users\\O'Neil\\Robotech\\tools\\perf\\nightly\\nightly.mjs",
	root: "C:\\Users\\O'Neil\\Robotech"
};

describe('nightly:install', () => {
	const script = installScript({ ...paths, register: true });

	it('registers a hidden per-user task at 4:00 AM that needs no admin', () => {
		expect(script).toContain("New-ScheduledTaskTrigger -Daily -At '4:00AM'");
		expect(script).toContain('-RunLevel Limited');
		expect(script).toContain(`Register-ScheduledTask -TaskName '${TASK_NAME}'`);
		expect(script).toContain(
			`"C:\\Users\\O''Neil\\Robotech\\tools\\latest\\hidden.vbs" "C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\O''Neil\\Robotech\\tools\\perf\\nightly\\nightly.mjs"`
		);
		expect(script).not.toMatch(/Highest|SYSTEM/);
	});

	it('never wakes the PC, never runs late, and never starts at install', () => {
		expect(script).not.toMatch(/WakeToRun|StartWhenAvailable|Start-ScheduledTask/);
	});

	it('runs at normal priority, not a task’s own below-normal', () => {
		expect(script).toContain('-Priority 4');
	});

	it('registers nothing on a dry run, and uninstalls by the same name', () => {
		const dry = installScript({ ...paths, register: false });
		expect(dry).not.toMatch(/Register-ScheduledTask|Start-ScheduledTask/);
		expect(dry).toContain('New-ScheduledTask ');
		expect(uninstallScript()).toContain(`Unregister-ScheduledTask -TaskName '${TASK_NAME}'`);
	});
});

describe('a night nobody wrote down', () => {
	const ran: Night = { v: 1, date: '2027-01-02', state: 'ran' };

	it('is said by the reader, once it is over on David’s clock', () => {
		expect(davidsDay(new Date('2027-01-03T13:30:00Z'))).toEqual({ date: '2027-01-03', hour: 5 });
		const during = unsaid([ran], new Date('2027-01-03T13:30:00Z'));
		expect(during).toEqual([]);
		const after = unsaid([ran], new Date('2027-01-03T14:30:00Z'));
		expect(after.map((n) => n.date)).toEqual(['2027-01-03']);
	});
});

it('reads main’s merges oldest first, by PR and title, each with the commit before it', () => {
	const log =
		'b\ta x\tMerge pull request #12 from baldie/issue-9\tTwo (#9)\n\0\na\t0\tA plain commit\t\0\n';
	expect(parseMerges(log)).toEqual([
		{ sha: 'a', parent: '0', title: 'A plain commit' },
		{ sha: 'b', parent: 'a', title: '#12 Two (#9)' }
	]);
});
