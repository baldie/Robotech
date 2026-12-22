// `npm run shot -- … --upload` (#1315): each PNG onto the `decision-media`
// branch, never `main` (CLAUDE.md "Images for cards"), as the Robotech Runner
// app (tools/autonomy/app-token.ts). The repo is public, so the raw URL renders
// in a PR, an issue or the GitHub mobile app.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { APP } from '../autonomy/app-token.ts';

export const MEDIA_BRANCH = 'decision-media';

/** The image extension for these bytes (PNG, JPEG, GIF, WebP magic), or null when not an image (#1724). */
export function imageExtension(bytes: Uint8Array): '.png' | '.jpg' | '.gif' | '.webp' | null {
	const at = (i: number, ...b: number[]) => b.every((v, k) => bytes[i + k] === v);
	if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return '.png';
	if (at(0, 0xff, 0xd8, 0xff)) return '.jpg';
	if (at(0, 0x47, 0x49, 0x46, 0x38)) return '.gif';
	if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return '.webp';
	return null;
}

/**
 * The name with the extension its bytes call for (#1724): a bare name gains it,
 * a wrong one (or `.jpeg`) is replaced, a matching one stays. Throws on a
 * file that is not an image.
 */
export function withImageExtension(name: string, bytes: Uint8Array): string {
	const ext = imageExtension(bytes);
	if (!ext) throw new Error(`${name} is not a PNG, JPEG, GIF or WebP image`);
	const m = /\.(png|jpe?g|gif|webp)$/i.exec(name);
	if (m) {
		const low = (m[1] ?? '').toLowerCase();
		const have = low === 'jpeg' ? 'jpg' : low;
		if (`.${have}` === ext) return name;
		return name.slice(0, m.index) + ext;
	}
	return name + ext;
}

/** Where a shot lands on the branch: `shots/<day>/<name>`, the day UTC. */
export function mediaPath(name: string, now = new Date()): string {
	return `shots/${now.toISOString().slice(0, 10)}/${name}`;
}

export function rawUrl(path: string, repo: string = APP.repo): string {
	return `https://raw.githubusercontent.com/${repo}/${MEDIA_BRANCH}/${path}`;
}

/** The proxy's refusal of an API write in a claude.ai cloud session (#1064): push with git instead. */
export const PROXY_REFUSED = /not permitted through this proxy/i;

/**
 * Puts `file` at `path` on the media branch and returns its raw URL; throws on
 * failure. The contents API as the app first; where a cloud session's proxy
 * refuses API writes, one commit pushed onto the branch with git plumbing,
 * which leaves the working tree, the index and the checked-out branch alone.
 */
export function uploadShot(file: string, wanted: string): string {
	const slash = wanted.lastIndexOf('/') + 1;
	const path = wanted.slice(0, slash) + withImageExtension(wanted.slice(slash), readFileSync(file));
	const api = uploadByApi(file, path);
	if (api === true) return rawUrl(path);
	if (!PROXY_REFUSED.test(api)) throw new Error(`upload of ${path} failed: ${api}`);
	uploadByGit(file, path);
	return rawUrl(path);
}

function git(args: string[], env: NodeJS.ProcessEnv = {}): string {
	const run = spawnSync('git', args, {
		encoding: 'utf8',
		env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1', ...env }
	});
	if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr || run.stdout}`);
	return run.stdout.trim();
}

/** One commit adding `path` on top of the branch's head, pushed; retried if the branch moved. */
export function uploadByGit(file: string, path: string): void {
	const dir = mkdtempSync(join(tmpdir(), 'shot-index-'));
	try {
		for (let attempt = 1; ; attempt++) {
			git(['fetch', '--depth=1', 'origin', `+refs/heads/${MEDIA_BRANCH}:refs/shot/media`]);
			const env = { GIT_INDEX_FILE: join(dir, `index-${attempt}`) };
			git(['read-tree', 'refs/shot/media'], env);
			const blob = git(['hash-object', '-w', file]);
			git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], env);
			const tree = git(['write-tree'], env);
			const commit = git([
				'commit-tree',
				tree,
				'-p',
				'refs/shot/media',
				'-m',
				`shot: ${path} (#1315)`
			]);
			try {
				git(['push', 'origin', `${commit}:refs/heads/${MEDIA_BRANCH}`]);
				return;
			} catch (e) {
				if (attempt >= 4) throw e;
			}
		}
	} finally {
		rmSync(dir, { recursive: true, force: true });
		spawnSync('git', ['update-ref', '-d', 'refs/shot/media']);
	}
}

/** True when the contents API took it, else what gh said. */
function uploadByApi(file: string, path: string): true | string {
	const dir = mkdtempSync(join(tmpdir(), 'shot-'));
	try {
		// The body goes through a file: a PNG's base64 is past what one argument may hold.
		const body = join(dir, 'body.json');
		writeFileSync(
			body,
			JSON.stringify({
				message: `shot: ${path} (#1315)`,
				branch: MEDIA_BRANCH,
				content: readFileSync(file).toString('base64')
			})
		);
		const run = spawnSync(
			process.execPath,
			[
				resolve(import.meta.dirname, '../../node_modules/tsx/dist/cli.mjs'),
				resolve(import.meta.dirname, '../autonomy/app-token.ts'),
				'gh',
				'api',
				'-X',
				'PUT',
				`repos/${APP.repo}/contents/${path}`,
				'--input',
				body,
				'--jq',
				'.content.path'
			],
			{ encoding: 'utf8' }
		);
		return run.status === 0 ? true : `${run.stderr}${run.stdout}`;
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
