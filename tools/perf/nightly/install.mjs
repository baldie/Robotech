// `npm run nightly:install` / `npm run nightly:uninstall` (#3865): a per-user
// task (Windows Task Scheduler, no admin) that starts the nightly run hidden at
// 4:00 AM on the PC's own clock. David runs these himself; agents never do, but
// for `--dry-run`, which prints the PowerShell and builds the task in memory
// without registering it. Made as `latest:install` is (#1378).
//
// The task never wakes the PC and never runs late: a night the PC was off or
// asleep is a missed night. It runs at normal priority, where a task's default
// is below it, or every number would be the PC's leftovers.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { isMainCheckout, psQuote } from '../../latest/install.mjs';

export const TASK_NAME = 'Robotech nightly perf';
/** On the PC's own clock. */
export const AT = '4:00AM';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');

/**
 * The PowerShell that registers the task (or, `register: false`, only builds
 * it in memory). Pure, so the test reads exactly what David would run.
 *
 * @param {{ node: string, vbs: string, script: string, root: string, register: boolean }} o
 */
export function installScript(o) {
	const argument = `//B //NoLogo "${o.vbs}" "${o.node}" "${o.script}"`;
	const desc = psQuote(
		`Times the game at ${AT} when nobody is using the PC (Robotech, #3865). Remove: npm run nightly:uninstall.`
	);
	const task = `-Description ${desc} -Action $a -Trigger $t -Settings $s -Principal $p`;
	return [
		"$ErrorActionPreference = 'Stop'",
		'$user = "$env:USERDOMAIN\\$env:USERNAME"',
		`$a = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ${psQuote(argument)} -WorkingDirectory ${psQuote(o.root)}`,
		`$t = New-ScheduledTaskTrigger -Daily -At ${psQuote(AT)}`,
		'$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -Priority 4 -ExecutionTimeLimit (New-TimeSpan -Hours 3)',
		'$p = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited',
		...(o.register
			? [`Register-ScheduledTask -TaskName ${psQuote(TASK_NAME)} ${task} -Force | Out-Null`]
			: [
					`New-ScheduledTask ${task} | Out-Null`,
					"'dry run: the task builds; nothing was registered'"
				])
	].join('\n');
}

/** The PowerShell that removes the task, if it exists. */
export function uninstallScript() {
	return [
		"$ErrorActionPreference = 'Stop'",
		`$task = Get-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -ErrorAction SilentlyContinue`,
		`if ($task) { Unregister-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -Confirm:$false; 'removed' } else { 'not installed' }`
	].join('\n');
}

/** @param {string} script */
function powershell(script) {
	const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
		encoding: 'utf8'
	});
	process.stdout.write(r.stdout ?? '');
	process.stderr.write(r.stderr ?? '');
	return r.status ?? 1;
}

function run(/** @type {string[]} */ argv) {
	const dryRun = argv.includes('--dry-run');
	if (process.platform !== 'win32') {
		console.error('nightly:install is Windows-only (Task Scheduler).');
		return 1;
	}
	if (argv.includes('--uninstall')) {
		if (dryRun) {
			console.log(uninstallScript());
			return 0;
		}
		const status = powershell(uninstallScript());
		if (status === 0)
			console.log(
				'No more nightly runs. The builds it kept are in the Robotech-nightly folder: to remove them too, git worktree remove --force ../Robotech-nightly'
			);
		return status;
	}
	const list = spawnSync('git', ['worktree', 'list', '--porcelain'], {
		cwd: ROOT,
		encoding: 'utf8'
	});
	if (!dryRun && !isMainCheckout(ROOT, list.stdout ?? '')) {
		console.error(
			`Run nightly:install from the main checkout, not ${ROOT}: worktrees get swept, and the task would point at a folder that is gone.`
		);
		return 1;
	}
	const script = installScript({
		node: process.execPath,
		vbs: path.resolve(HERE, '../../latest/hidden.vbs'),
		script: path.join(HERE, 'nightly.mjs'),
		root: ROOT,
		register: !dryRun
	});
	if (dryRun) console.log(`${script}\n`);
	const status = powershell(script);
	if (status === 0 && !dryRun)
		console.log(
			`Registered "${TASK_NAME}": every night at ${AT}, only while the PC is on, awake and not in use. ` +
				'Nothing runs now. What it finds is in Mach’s report. Remove it with npm run nightly:uninstall.'
		);
	return status;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	process.exitCode = run(process.argv.slice(2));
}
