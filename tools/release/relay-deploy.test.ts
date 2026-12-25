// The relay follows the page (#2602, card #2546 option A). The changed-files
// check runs against a real repository, so the pathspecs are git's own.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { planRelay, relayChanged, RELAY_PATHS, type RelayDeps } from './relay-deploy.ts';
import { liveCommit } from './vercel.ts';

const ROOT = join(import.meta.dirname, '..', '..');

let repo = '';
/** One commit per merge, in order: what each touched. */
const sha: Record<string, string> = {};

function git(...args: string[]): string {
	return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
}

function merge(name: string, file: string): void {
	mkdirSync(dirname(join(repo, file)), { recursive: true });
	writeFileSync(join(repo, file), name);
	git('add', '.');
	git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', name);
	sha[name] = git('rev-parse', 'HEAD');
}

beforeAll(() => {
	repo = mkdtempSync(join(tmpdir(), 'relay-follow-'));
	git('init', '-q');
	merge('start', 'src/server/main.ts');
	merge('view', 'src/render/hud.ts');
	merge('protocol', 'src/core/net/mp/messages.ts');
	merge('docs', 'README.md');
	merge('unreleased', 'src/server/main.ts');
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

/** The page is live from `live`; the relay runs `relay`. */
function deps(live: string, relay: string | null): RelayDeps {
	return {
		liveCommit: async () => sha[live]!,
		relayCommit: () => (relay === null ? null : (sha[relay] ?? relay)),
		changed: (from, to) => relayChanged(from, to, repo)
	};
}
const released = { event: 'workflow_run', release: 'success', head: 'main-head' };

describe('planRelay, after a release of the page', () => {
	it('page live with relay changes: deploys the commit the page was built from, not main', async () => {
		// "unreleased" is on main already, and is not what the page runs.
		expect(await planRelay(released, deps('protocol', 'view'))).toMatchObject({
			deploy: true,
			commit: sha['protocol']
		});
	});

	it('page live without relay changes: no deploy', async () => {
		expect((await planRelay(released, deps('view', 'start'))).deploy).toBe(false);
		expect((await planRelay(released, deps('view', 'view'))).deploy).toBe(false);
	});

	it('several merges released at once: one that touched the relay is enough, though the last did not', async () => {
		expect(await planRelay(released, deps('docs', 'start'))).toMatchObject({
			deploy: true,
			commit: sha['docs']
		});
	});

	it('a failed release check never deploys, and asks nobody', async () => {
		const never = (): never => {
			throw new Error('asked');
		};
		const asked: RelayDeps = { liveCommit: never, relayCommit: never, changed: never };
		for (const release of ['failure', 'timed_out', 'skipped', ''])
			expect((await planRelay({ ...released, release }, asked)).deploy, release).toBe(false);
	});

	it('a gate cancelled by a newer one, just after it promoted, still brings the relay along', async () => {
		const cancelled = { ...released, release: 'cancelled' };
		expect((await planRelay(cancelled, deps('protocol', 'view'))).deploy).toBe(true);
		expect((await planRelay(cancelled, deps('protocol', 'protocol'))).deploy).toBe(false);
	});

	it('deploys when it cannot tell what the relay runs: no label yet, or a commit git does not know', async () => {
		expect((await planRelay(released, deps('view', null))).deploy).toBe(true);
		expect((await planRelay(released, deps('view', 'f'.repeat(40)))).deploy).toBe(true);
	});
});

describe('planRelay, a manual run', () => {
	it('deploys the ref it was started on, asking nobody', async () => {
		const never = (): never => {
			throw new Error('asked');
		};
		expect(
			await planRelay(
				{ event: 'workflow_dispatch', release: '', head: 'picked' },
				{ liveCommit: never, relayCommit: never, changed: never }
			)
		).toMatchObject({ deploy: true, commit: 'picked' });
	});
});

describe('liveCommit', () => {
	const vercel = (id: string | null, commit: string | null) => ({
		getProject: async () => ({ productionDeploymentId: id, lastAliasRequest: null, name: 'p' }),
		getDeployment: async (asked: string) => ({
			id: asked,
			url: 'https://x',
			target: 'production',
			readyState: 'READY',
			sha: asked === 'dpl_live' ? commit : 'wrong'
		})
	});
	it('is the commit of the deployment production serves', async () => {
		expect(await liveCommit(vercel('dpl_live', 'abc'), 'prj')).toBe('abc');
	});
	it('throws rather than guess', async () => {
		await expect(liveCommit(vercel(null, 'abc'), 'prj')).rejects.toThrow(/live/);
		await expect(liveCommit(vercel('dpl_live', null), 'prj')).rejects.toThrow(/commit/);
	});
});

it('RELAY_PATHS holds everything the Dockerfile copies in', () => {
	const copied = [...readFileSync(join(ROOT, 'Dockerfile'), 'utf8').matchAll(/^COPY (?!--)(.+)$/gm)]
		.flatMap((m) => m[1]!.split(/\s+/).slice(0, -1))
		.map((p) => p.replace(/^\.\//, ''));
	expect(copied).toContain('src/core');
	for (const file of copied)
		expect(
			RELAY_PATHS.some((p) => file === p || file.startsWith(`${p}/`)),
			file
		).toBe(true);
});
