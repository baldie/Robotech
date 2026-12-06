// Takes CI's renders as the committed Linux baselines (#107).
//
//   npm run visual:accept              the latest CI run of the current branch
//   npm run visual:accept -- <run-id>  a given run
//
// CI's `visual` job uploads every shot it took as the `visual-diff` artifact,
// pass or fail. A deliberate visual change is: push, look at the failing
// diff, run this, commit the new baselines. Downloads as the Robotech Runner
// app (CLAUDE.md: agents never act as David on GitHub).
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SHOTS } from './shots.ts';

const LINUX = 'tools/visual/baselines/linux';

function gh(args: string[]): string {
	const result = spawnSync('npx', ['tsx', 'tools/autonomy/app-token.ts', 'gh', ...args], {
		encoding: 'utf8',
		shell: process.platform === 'win32'
	});
	if (result.status !== 0) {
		console.error(result.stderr || result.stdout);
		process.exit(1);
	}
	return result.stdout.trim();
}

let run = process.argv[2];
if (!run) {
	const branch = spawnSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).stdout.trim();
	run = gh([
		'run',
		'list',
		'--workflow',
		'CI',
		'--branch',
		branch,
		'--limit',
		'1',
		'--json',
		'databaseId',
		'--jq',
		'.[0].databaseId'
	]);
	if (!run) {
		console.error(`No CI run found for branch ${branch}.`);
		process.exit(1);
	}
}
const dir = mkdtempSync(join(tmpdir(), 'visual-accept-'));
try {
	gh(['run', 'download', run, '-n', 'visual-diff', '-D', dir]);
	mkdirSync(LINUX, { recursive: true });
	for (const shot of SHOTS) {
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
