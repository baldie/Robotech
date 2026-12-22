// `npm run latest:install` / `npm run latest:uninstall` (#1378): a per-user
// logon task (Windows Task Scheduler, no admin) that starts `npm run latest`
// hidden whenever David logs on. David runs these himself; agents never
// register the task on his machine. `--dry-run` prints the PowerShell it would
// run and, on Windows, builds the task in memory (New-ScheduledTask) to prove
// the script is valid, without registering anything.
//
// The task runs `wscript.exe hidden.vbs <node.exe> <latest.mjs>` from the main
// checkout, so a `git pull` there updates the watcher on its next start. The
// trigger is scoped to the current user and the principal runs Limited: that
// is what lets a standard (unelevated) user register it.

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const TASK_NAME = 'Robotech latest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

/** A PowerShell single-quoted string literal. */
export function psQuote(/** @type {string} */ s) {
	return `'${s.replace(/'/g, "''")}'`;
}

/**
 * The PowerShell that registers the task (or, `register: false`, only builds
 * it in memory). Pure, so the test reads exactly what David would run.
 *
 * @param {{ node: string, vbs: string, script: string, root: string, register: boolean }} o
 */
export function installScript(o) {
	const argument = `//B //NoLogo "${o.vbs}" "${o.node}" "${o.script}"`;
	const lines = [
		"$ErrorActionPreference = 'Stop'",
		'$user = "$env:USERDOMAIN\\$env:USERNAME"',
		`$a = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ${psQuote(argument)} -WorkingDirectory ${psQuote(o.root)}`,
		'$t = New-ScheduledTaskTrigger -AtLogOn -User $user',
		'$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)',
		'$p = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited'
	];
	const desc = psQuote(
		'Starts npm run latest (Robotech, #1378): main built and served on port 4180.'
	);
	if (o.register) {
		lines.push(
			`Register-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -Description ${desc} -Action $a -Trigger $t -Settings $s -Principal $p -Force | Out-Null`,
			`Start-ScheduledTask -TaskName ${psQuote(TASK_NAME)}`
		);
	} else {
		lines.push(
			`New-ScheduledTask -Description ${desc} -Action $a -Trigger $t -Settings $s -Principal $p | Out-Null`,
			"'dry run: the task builds; nothing was registered'"
		);
	}
	return lines.join('\n');
}

/** The PowerShell that removes the task, if it exists. */
export function uninstallScript() {
	return [
		"$ErrorActionPreference = 'Stop'",
		`$task = Get-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -ErrorAction SilentlyContinue`,
		`if ($task) { Unregister-ScheduledTask -TaskName ${psQuote(TASK_NAME)} -Confirm:$false; 'removed' } else { 'not installed' }`
	].join('\n');
}

/** Whether `root` is the main checkout per `git worktree list --porcelain`. */
export function isMainCheckout(/** @type {string} */ root, /** @type {string} */ porcelain) {
	const first = /^worktree (.+)$/m.exec(porcelain.replace(/\r\n/g, '\n'))?.[1];
	if (!first) return false;
	const norm = (/** @type {string} */ p) => path.resolve(p).replace(/\\/g, '/').toLowerCase();
	return norm(first) === norm(root);
}

/** @param {string} script */
function powershell(script) {
	return spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
		encoding: 'utf8'
	});
}

function run(/** @type {string[]} */ argv) {
	const uninstall = argv.includes('--uninstall');
	const dryRun = argv.includes('--dry-run');
	if (process.platform !== 'win32') {
		console.error('latest:install is Windows-only (Task Scheduler).');
		return 1;
	}
	if (uninstall) {
		if (dryRun) {
			console.log(uninstallScript());
			return 0;
		}
		const r = powershell(uninstallScript());
		process.stdout.write(r.stdout ?? '');
		process.stderr.write(r.stderr ?? '');
		if (r.status === 0)
			console.log(
				`The logon task is gone. A watcher already running keeps running until you log off; to stop it now: netstat -ano | findstr :4180, then taskkill /PID <pid> /F.`
			);
		return r.status ?? 1;
	}
	const list = spawnSync('git', ['worktree', 'list', '--porcelain'], {
		cwd: ROOT,
		encoding: 'utf8'
	});
	if (!dryRun && !isMainCheckout(ROOT, list.stdout ?? '')) {
		console.error(
			`Run latest:install from the main checkout, not ${ROOT}: worktrees get swept, and the task would point at a folder that is gone.`
		);
		return 1;
	}
	const script = installScript({
		node: process.execPath,
		vbs: path.join(HERE, 'hidden.vbs'),
		script: path.join(HERE, 'latest.mjs'),
		root: ROOT,
		register: !dryRun
	});
	if (dryRun) console.log(`${script}\n`);
	const r = powershell(script);
	process.stdout.write(r.stdout ?? '');
	process.stderr.write(r.stderr ?? '');
	if (r.status !== 0) return r.status ?? 1;
	if (!dryRun)
		console.log(
			`Registered "${TASK_NAME}": npm run latest now starts hidden at every logon, and it has just been started. ` +
				`Open http://localhost:4180/ (the LAN URL is in ${'Robotech-latest/.latest/latest.log'}). Remove it with npm run latest:uninstall.`
		);
	return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	process.exitCode = run(process.argv.slice(2));
}
