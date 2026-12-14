// Spawn options for npm and npx (#1199). On Windows both are `.cmd` shims,
// which Node spawns only through a shell (`spawnSync('npx', …)` without one
// fails with ENOENT, and a `.cmd` path without one with EINVAL since Node's
// CVE-2024-27980 fix). Every tool that spawns npm or npx goes through here.
//
// With `shell: true` Node joins the arguments with spaces for cmd.exe, so an
// argument holding whitespace is quoted. cmd still splits on `&`, `|`, `<`,
// `>` and `^`: pass query strings as `-f` fields, never `?a=1&b=2`.

export type NpmCommand = 'npm' | 'npx';

export interface NpmSpawn {
	command: NpmCommand;
	args: string[];
	shell: boolean;
}

export function npmSpawn(
	command: NpmCommand,
	args: readonly string[],
	platform: NodeJS.Platform = process.platform
): NpmSpawn {
	if (platform !== 'win32') return { command, args: [...args], shell: false };
	return {
		command,
		args: args.map((a) => (a === '' || /\s/.test(a) ? `"${a}"` : a)),
		shell: true
	};
}

/** The parts of a spawnSync result a failure message reads. */
export interface SpawnResult {
	status: number | null;
	stdout: string | null;
	stderr: string | null;
	error?: Error;
	signal?: NodeJS.Signals | null;
}

/** Why a spawn failed: the spawn's own error first, as stderr is empty then. */
export function spawnFailure(r: SpawnResult): string {
	if (r.error?.message) return r.error.message;
	const text = (r.stderr || '').trim() || (r.stdout || '').trim();
	if (text) return text;
	if (r.signal) return `killed by ${r.signal}`;
	return `exit ${r.status ?? 1}`;
}
