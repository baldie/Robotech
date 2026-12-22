// Takes CI's renders as the committed Linux baselines (#107).
//
//   npm run visual:accept              the finished CI run of this commit (HEAD)
//   npm run visual:accept -- <run-id>  a given run, which must also be of HEAD
//
// CI's `visual` job uploads every shot it took as the `visual-diff` artifact,
// pass or fail. A deliberate visual change is: push, look at the failing
// diff, run this, commit the new baselines. Downloads as the Robotech Runner
// app (CLAUDE.md: agents never act as David on GitHub).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { npmSpawn, spawnFailure } from '../npm-spawn.ts';
import { shotSet } from './shots.ts';
import { pickRun, REPO, type ApiRun } from './accept-run.ts';

const LINUX = 'tools/visual/baselines/linux';

function gh(args: string[]): string {
	const npx = npmSpawn('npx', ['tsx', 'tools/autonomy/app-token.ts', 'gh', ...args]);
	const result = spawnSync(npx.command, npx.args, { encoding: 'utf8', shell: npx.shell });
	if (result.status !== 0) {
		console.error(`visual:accept: gh ${args.join(' ')} failed: ${spawnFailure(result)}`);
		process.exit(1);
	}
	return result.stdout.trim();
}

// Only this commit's own finished run, from this repo: never a fork's, never
// an older push's (#113 review). A run id given by hand is checked the same way.
const head = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
const runs = JSON.parse(
	// Query as -f fields, not `?a=1&b=2`: on Windows gh runs through cmd, where `&` splits the line.
	gh([
		'api',
		'-X',
		'GET',
		`repos/${REPO}/actions/runs`,
		'-f',
		`head_sha=${head}`,
		'-f',
		'per_page=50',
		'--jq',
		'.workflow_runs'
	])
) as ApiRun[];
const wanted = process.argv[2];
const picked = pickRun(wanted ? runs.filter((r) => String(r.id) === wanted) : runs, head);
if (!picked.ok) {
	console.error(`visual:accept: ${picked.reason}`);
	process.exit(1);
}
const run = String(picked.id);
const dir = mkdtempSync(join(tmpdir(), 'visual-accept-'));
try {
	gh(['run', 'download', run, '-n', 'visual-diff', '-D', dir]);
	mkdirSync(LINUX, { recursive: true });
	// CI renders the desktop shots only: the phone ones are off (#1430).
	for (const shot of shotSet(false)) {
		const from = join(dir, `${shot.name}.actual.png`);
		if (!existsSync(from)) {
			console.error(`run ${run} has no render of ${shot.name}; left as it was`);
			continue;
		}
		copyFileSync(from, join(LINUX, `${shot.name}.png`));
		console.log(`accepted ${shot.name} from run ${run}`);
	}
} finally {
	rmSync(dir, { recursive: true, force: true });
}
