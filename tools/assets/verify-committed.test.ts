import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { findDrift } from './verify-committed';

// Real git, real temp repo. If git is absent these tests fail loudly (spawn
// ENOENT) rather than pass: findDrift lets the error propagate on purpose.
const made: string[] = [];
afterAll(async () => {
	await Promise.all(made.map((d) => rm(d, { recursive: true, force: true })));
});

const git = (cwd: string, ...args: string[]) =>
	execFileSync(
		'git',
		['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args],
		{ cwd, stdio: 'pipe' }
	);

async function put(repo: string, rel: string, text: string) {
	const p = join(repo, rel);
	await mkdir(dirname(p), { recursive: true });
	await writeFile(p, text);
}

let repo: string;
beforeEach(async () => {
	repo = await mkdtemp(join(tmpdir(), 'drift-'));
	made.push(repo);
	git(repo, 'init', '-q');
	await put(repo, 'public/assets/a/scene.gltf', '{}\n');
	await put(repo, 'public/assets/manifest.json', '[]\n');
	await put(repo, 'public/decoders/meshopt_decoder.js', 'm\n');
	await put(repo, 'src/other.ts', 'x\n');
	git(repo, 'add', '-A');
	git(repo, 'commit', '-q', '-m', 'base');
});

describe('findDrift', () => {
	it('reports nothing for a clean tree', () => {
		expect(findDrift(repo)).toEqual([]);
	});

	it('reports a modified committed file', async () => {
		await put(repo, 'public/assets/a/scene.gltf', '{"x":1}\n');
		const drift = findDrift(repo);
		expect(drift).toHaveLength(1);
		expect(drift[0]).toMatch(/^ M public\/assets\/a\/scene\.gltf$/);
	});

	it('reports a deleted committed file', async () => {
		await unlink(join(repo, 'public/assets/manifest.json'));
		const drift = findDrift(repo);
		expect(drift).toHaveLength(1);
		expect(drift[0]).toMatch(/^ D public\/assets\/manifest\.json$/);
	});

	it('reports a newly created untracked file, which git diff would miss', async () => {
		await put(repo, 'public/assets/b/new.bin', 'n');
		expect(() => git(repo, 'diff', '--exit-code', 'public/assets')).not.toThrow();
		const drift = findDrift(repo);
		expect(drift).toEqual(['?? public/assets/b/new.bin']);
	});

	// `npm run assets` also copies Babylon's decoders into public/decoders, so a
	// Babylon upgrade that changes them must not deploy stale copies silently.
	it('reports drift in public/decoders too', async () => {
		await put(repo, 'public/decoders/meshopt_decoder.js', 'changed\n');
		await put(repo, 'public/decoders/new.wasm', 'n');
		expect(findDrift(repo)).toEqual([
			' M public/decoders/meshopt_decoder.js',
			'?? public/decoders/new.wasm'
		]);
	});

	it('ignores a dirty file outside public/assets', async () => {
		await put(repo, 'src/other.ts', 'changed\n');
		await put(repo, 'src/untracked.ts', 'u\n');
		expect(findDrift(repo)).toEqual([]);
	});
});
