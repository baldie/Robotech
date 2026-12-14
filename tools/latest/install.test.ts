// `npm run latest:install` (#1378): the PowerShell it would run, read as text.
// Nothing here registers a task; David runs install himself.

import { describe, expect, it } from 'vitest';

import { TASK_NAME, installScript, isMainCheckout, psQuote, uninstallScript } from './install.mjs';

const paths = {
	node: 'C:\\Program Files\\nodejs\\node.exe',
	vbs: "C:\\Users\\O'Neil\\Robotech\\tools\\latest\\hidden.vbs",
	script: "C:\\Users\\O'Neil\\Robotech\\tools\\latest\\latest.mjs",
	root: "C:\\Users\\O'Neil\\Robotech"
};

describe('latest:install', () => {
	const script = installScript({ ...paths, register: true });

	it('registers a per-user logon task that needs no admin', () => {
		expect(script).toContain('New-ScheduledTaskTrigger -AtLogOn -User $user');
		expect(script).toContain('-RunLevel Limited');
		expect(script).toContain('-LogonType Interactive');
		expect(script).toContain(`Register-ScheduledTask -TaskName ${psQuote(TASK_NAME)}`);
		expect(script).not.toMatch(/Highest|SYSTEM/);
	});

	it('starts the watcher hidden through wscript, with every path quoted', () => {
		expect(script).toContain("-Execute 'wscript.exe'");
		expect(script).toContain(
			`//B //NoLogo "C:\\Users\\O''Neil\\Robotech\\tools\\latest\\hidden.vbs" "C:\\Program Files\\nodejs\\node.exe" "C:\\Users\\O''Neil\\Robotech\\tools\\latest\\latest.mjs"`
		);
		expect(script).toContain("-WorkingDirectory 'C:\\Users\\O''Neil\\Robotech'");
	});

	it('only builds the task in memory on a dry run', () => {
		const dry = installScript({ ...paths, register: false });
		expect(dry).not.toMatch(/Register-ScheduledTask|Start-ScheduledTask/);
		expect(dry).toContain('New-ScheduledTask ');
	});

	it('uninstalls by name, quietly when absent', () => {
		expect(uninstallScript()).toContain(
			`Unregister-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -Confirm:$false`
		);
		expect(uninstallScript()).toContain('not installed');
	});

	it('runs only from the main checkout', () => {
		const porcelain =
			'worktree C:/Users/David/Robotech\nHEAD a\n\nworktree C:/Users/David/Robotech-1\n';
		expect(isMainCheckout('C:\\Users\\David\\Robotech', porcelain)).toBe(true);
		expect(isMainCheckout('C:\\Users\\David\\Robotech-1', porcelain)).toBe(false);
	});
});
