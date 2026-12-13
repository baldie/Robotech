import { describe, expect, it } from 'vitest';
import { npmSpawn, spawnFailure } from './npm-spawn.ts';

// #1199: on Windows npm and npx are .cmd shims, which spawn only through a
// shell. These check the options alone; no process is started.
describe('npmSpawn', () => {
	it('runs npx through the shell on win32', () => {
		expect(npmSpawn('npx', ['tsx', 'a.ts', 'gh', 'api', 'x'], 'win32')).toEqual({
			command: 'npx',
			args: ['tsx', 'a.ts', 'gh', 'api', 'x'],
			shell: true
		});
	});

	it('runs npm through the shell on win32', () => {
		expect(npmSpawn('npm', ['run', 'ci:fast'], 'win32')).toEqual({
			command: 'npm',
			args: ['run', 'ci:fast'],
			shell: true
		});
	});

	it('quotes an argument with a space on win32, where the shell joins them', () => {
		const { args } = npmSpawn('npm', ['install', '--prefix', 'C:\\My Repo\\x'], 'win32');
		expect(args).toEqual(['install', '--prefix', '"C:\\My Repo\\x"']);
	});

	it('spawns directly, with no shell and no quoting, on linux', () => {
		expect(npmSpawn('npx', ['tsx', 'a b.ts'], 'linux')).toEqual({
			command: 'npx',
			args: ['tsx', 'a b.ts'],
			shell: false
		});
		expect(npmSpawn('npm', ['run', 'ci'], 'darwin').shell).toBe(false);
	});
});

describe('spawnFailure', () => {
	it('names the spawn error when the process never started', () => {
		const error = Object.assign(new Error('spawnSync npx ENOENT'), { code: 'ENOENT' });
		expect(spawnFailure({ status: null, stdout: '', stderr: '', error })).toBe(
			'spawnSync npx ENOENT'
		);
	});

	it('falls back to stderr, then stdout, then the exit status', () => {
		expect(spawnFailure({ status: 1, stdout: 'out', stderr: ' err \n' })).toBe('err');
		expect(spawnFailure({ status: 1, stdout: 'out\n', stderr: '' })).toBe('out');
		expect(spawnFailure({ status: 3, stdout: '', stderr: '' })).toBe('exit 3');
		expect(spawnFailure({ status: null, stdout: null, stderr: null, signal: 'SIGTERM' })).toBe(
			'killed by SIGTERM'
		);
	});
});
