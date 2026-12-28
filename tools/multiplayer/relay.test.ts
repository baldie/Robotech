// The relay's container and deploy (#1586, multiplayer spec section 9, written
// first). The relay ships as one bundled file in a small Node image on Cloud
// Run; the deploy script only prints its `gcloud run deploy` command until the
// credentials card is answered.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import process from 'node:process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bundleRelay, type RelayBundle } from './bundle';
import { deployCommand, deployText, RELAY } from './deploy';

const ROOT = join(import.meta.dirname, '..', '..');
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');

describe('the deploy command (#1586)', () => {
	it("names David's project and the decided settings: one instance at most, none at rest, the longest socket", () => {
		const argv = deployCommand();
		expect(argv.slice(0, 4)).toEqual(['gcloud', 'run', 'deploy', 'robotech-relay']);
		expect(argv).toEqual(
			expect.arrayContaining([
				'--project=robotech-relay',
				'--region=us-central1',
				'--source=.',
				'--max-instances=1',
				'--min-instances=0',
				'--timeout=3600',
				'--allow-unauthenticated'
			])
		);
		expect(RELAY.maxInstances).toBe(1);
		expect(RELAY.minInstances).toBe(0);
	});

	it('takes every socket into the one instance: concurrency is Cloud Run’s most', () => {
		expect(deployCommand()).toContain('--concurrency=1000');
	});

	it('mounts the Cloud Storage high-scores bucket on gen2 and sets HISCORES_FILE (#2081, #2128)', () => {
		const argv = deployCommand();
		expect(argv).toEqual(
			expect.arrayContaining([
				'--execution-environment=gen2',
				'--add-volume=name=hiscores,type=cloud-storage,bucket=robotech-relay-bucket-820747493571',
				'--add-volume-mount=volume=hiscores,mount-path=/mnt/hiscores',
				'--set-env-vars=HISCORES_FILE=/mnt/hiscores/hiscores.json'
			])
		);
		expect(RELAY.executionEnvironment).toBe('gen2');
		expect(RELAY.hiscoresBucket).toBe('robotech-relay-bucket-820747493571');
		expect(RELAY.hiscoresFile).toBe('/mnt/hiscores/hiscores.json');
	});

	it('the script prints the command, says it does not run it until the credentials card is answered, and cannot run it', () => {
		const text = deployText();
		expect(text).toContain(deployCommand().join(' '));
		expect(text).toMatch(/not run/i);
		expect(text).toMatch(/credentials card/i);
		// Nothing in it launches a process, so printing is all it can do.
		expect(read('tools/multiplayer/deploy.ts')).not.toMatch(/child_process|execa|spawn|exec\(/);
	});
});

describe('the relay bundle (#1586)', () => {
	let out = '';
	let bundle: RelayBundle;
	beforeAll(async () => {
		out = mkdtempSync(join(tmpdir(), 'relay-'));
		bundle = await bundleRelay(out);
	}, 30_000);
	afterAll(() => rmSync(out, { recursive: true, force: true }));

	it('is one file that needs nothing but Node: no package import, no Babylon', () => {
		expect(existsSync(bundle.file)).toBe(true);
		const code = readFileSync(bundle.file, 'utf8');
		const imports = [...code.matchAll(/^import\s.*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
		expect(imports.length).toBeGreaterThan(0);
		for (const spec of imports) expect(spec).toMatch(/^node:/);
		expect(code).not.toContain('@babylonjs');
	});

	it("starts on the host's PORT, answers /health, and a SIGTERM (Cloud Run's stop) ends it cleanly", async () => {
		expect(existsSync(bundle.file)).toBe(true);
		const port = await freePort();
		const child = spawn(process.execPath, [bundle.file], {
			env: { ...process.env, PORT: String(port) },
			stdio: ['ignore', 'pipe', 'pipe']
		});
		const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((done) =>
			child.on('exit', (code, signal) => done({ code, signal }))
		);
		try {
			await new Promise<void>((ready, fail) => {
				child.stdout.on(
					'data',
					(d: Buffer) => d.toString().includes('Multiplayer server on') && ready()
				);
				child.on('exit', (code) => fail(new Error(`exited ${code}`)));
			});
			const res = await fetch(`http://127.0.0.1:${port}/health`);
			expect(res.status).toBe(200);
			expect(await res.text()).toBe('ok');
		} finally {
			child.kill('SIGTERM');
		}
		const end = await exited;
		if (process.platform === 'win32') {
			// Windows has no deliverable POSIX SIGTERM: Node's `child.kill('SIGTERM')`
			// terminates the process directly without invoking `process.on('SIGTERM')`,
			// so clean SIGTERM exit (code 0) is verified on Linux (CI and Cloud Run).
			expect(end).toEqual({ code: null, signal: 'SIGTERM' });
		} else {
			expect(end).toEqual({ code: 0, signal: null });
		}
	}, 20_000);

	it('every source file it is built from is sent to the build: .gcloudignore and .dockerignore let it in', () => {
		expect(existsSync(join(ROOT, '.gcloudignore'))).toBe(true);
		expect(existsSync(join(ROOT, '.dockerignore'))).toBe(true);
		const sources = bundle.inputs
			.map((file) => file.replaceAll('\\', '/'))
			// Packages (a worktree may link node_modules from elsewhere) and virtual modules are npm ci's.
			.filter((file) => !file.includes('/node_modules/') && !file.startsWith('\0'))
			.map((file) => relative(ROOT, file).replaceAll('\\', '/'));
		expect(sources).toContain('src/server/main.ts');
		for (const ignore of ['.gcloudignore', '.dockerignore']) {
			const sent = allowList(read(ignore));
			for (const file of sources)
				expect(
					sent.some((p) => file === p || file.startsWith(`${p}/`)),
					`${ignore}: ${file}`
				).toBe(true);
			for (const file of [
				'package.json',
				'package-lock.json',
				'Dockerfile',
				'tools/multiplayer/bundle.ts'
			])
				expect(
					sent.some((p) => file === p || file.startsWith(`${p}/`)),
					`${ignore}: ${file}`
				).toBe(true);
		}
	});

	it('re-includes nested paths only as whole folders: Cloud Build dropped a lone nested file (#2037)', () => {
		// David's first deploy failed with `COPY failed: ... tools/multiplayer/bundle.ts: file does
		// not exist`: a single file re-included under an excluded folder never reached the build,
		// while folder re-includes (src/core, src/server) did. Top-level files are fine.
		for (const ignore of ['.gcloudignore', '.dockerignore'])
			for (const p of allowList(read(ignore)).filter((p) => p.includes('/')))
				expect(statSync(join(ROOT, p)).isDirectory(), `${ignore}: ${p} is a lone nested file`).toBe(
					true
				);
	});
});

describe('the Dockerfile (#1586)', () => {
	it('builds the bundle, then runs it alone in a slim Node image as the node user', () => {
		expect(existsSync(join(ROOT, 'Dockerfile'))).toBe(true);
		const docker = read('Dockerfile');
		const engines = (JSON.parse(read('package.json')) as { engines: { node: string } }).engines
			.node;
		const froms = [...docker.matchAll(/^FROM\s+node:(\d+)-slim\b/gm)].map((m) => m[1]!);
		expect(froms.length).toBe(2);
		for (const major of froms) expect(engines).toContain(`${major}.x`);
		expect(docker).toContain('npm ci');
		expect(docker).toContain('tools/multiplayer/bundle.ts');
		const last = docker.slice(docker.lastIndexOf('FROM'));
		expect(last).toMatch(/^USER node$/m);
		expect(last).toMatch(/^CMD \["node", "relay\.mjs"\]$/m);
		expect(last).not.toContain('npm ci');
	});
});

/** The paths an allow-list ignore file sends: it ignores everything, then names what goes. */
function allowList(text: string): string[] {
	const lines = text
		.split('\n')
		.map((l) => l.trim())
		.filter((l) => l && !l.startsWith('#'));
	expect(['*', '/*', '/**']).toContain(lines[0]);
	return lines
		.filter((l) => l.startsWith('!'))
		.map((l) =>
			l
				.slice(1)
				.replace(/^\//, '')
				.replace(/\/(\*\*)?$/, '')
		)
		.filter((p) => !p.includes('*'));
}

function freePort(): Promise<number> {
	return new Promise((done, fail) => {
		const server = createServer();
		server.on('error', fail);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			const port = typeof address === 'object' && address ? address.port : 0;
			server.close(() => done(port));
		});
	});
}
