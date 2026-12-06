// One-off: move every card from Robotech.kanban.md, on every branch that still
// has it, into GitHub issues. Safe to re-run: each issue carries a kanban-id
// marker and existing markers are skipped.
//
//   npx tsx tools/autonomy/migrate-board.ts            # dry run
//   npx tsx tools/autonomy/migrate-board.ts --apply    # create issues
//   npx tsx tools/autonomy/migrate-board.ts --apply --sync  # also rewrite stale ones
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { mergeBoards, parseBoard, toIssueSpec, type Card, type IssueSpec } from './board.ts';
import { ghCli, type GhClient } from './gh.ts';
import { LABELS } from './labels.ts';

/** Most advanced first: the first copy of a card wins. */
export const BOARD_REFS = [
	'main',
	'asset-pipeline',
	'codex/flight-core',
	'codex/music-vitest',
	'origin/main'
];

export async function ensureLabels(gh: GhClient): Promise<string[]> {
	const existing = new Set(await gh.listLabels());
	const created: string[] = [];
	for (const label of LABELS) {
		if (existing.has(label.name)) continue;
		await gh.createLabel(label);
		created.push(label.name);
	}
	return created;
}

export interface MigrationResult {
	created: number[];
	skipped: string[];
	updated: number[];
	wouldCreate: string[];
}

const sameLabels = (a: string[], b: string[]): boolean =>
	a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

const markerOf = (key: string): string => `<!-- kanban-id: ${key} -->`;

export async function migrate(
	gh: GhClient,
	specs: IssueSpec[],
	opts: { apply: boolean; sync?: boolean }
): Promise<MigrationResult> {
	const existing = await gh.listIssues();
	const result: MigrationResult = { created: [], skipped: [], updated: [], wouldCreate: [] };
	for (const spec of specs) {
		const found = existing.find((i) => i.body.includes(markerOf(spec.key)));
		if (found) {
			result.skipped.push(spec.key);
			if (opts.apply && opts.sync) {
				let changed = false;
				if (found.body !== spec.body || !sameLabels(found.labels, spec.labels)) {
					await gh.updateIssue(found.number, { body: spec.body, labels: spec.labels });
					changed = true;
				}
				if (found.closed !== spec.closed) {
					await gh.setClosed(found.number, spec.closed);
					changed = true;
				}
				if (changed) result.updated.push(found.number);
			}
			continue;
		}
		if (!opts.apply) {
			result.wouldCreate.push(spec.key);
			continue;
		}
		const number = await gh.createIssue(spec);
		if (spec.closed) await gh.setClosed(number, true);
		result.created.push(number);
	}
	return result;
}

function readBoard(ref: string): Card[] | null {
	const out = spawnSync('git', ['show', `${ref}:Robotech.kanban.md`], { encoding: 'utf8' });
	return out.status === 0 ? parseBoard(out.stdout) : null;
}

async function main(): Promise<void> {
	const apply = process.argv.includes('--apply');
	const sync = process.argv.includes('--sync');
	const repoFlag = process.argv.indexOf('--repo');
	const repo = repoFlag > -1 ? process.argv[repoFlag + 1]! : 'baldie/Robotech';

	const boards: Card[][] = [];
	for (const ref of BOARD_REFS) {
		const cards = readBoard(ref);
		console.log(`${ref}: ${cards ? `${cards.length} cards` : 'no board'}`);
		if (cards) boards.push(cards);
	}
	const specs = mergeBoards(boards).map(toIssueSpec);
	for (const s of specs) {
		console.log(`  ${s.closed ? 'closed' : 'open  '} [${s.labels.join(',')}] ${s.title}`);
	}
	console.log(`${specs.length} unique cards`);

	if (!apply) {
		console.log('Dry run. Pass --apply to create issues.');
		return;
	}
	const gh = ghCli(repo);
	const labels = await ensureLabels(gh);
	console.log(`labels created: ${labels.length}`);
	const result = await migrate(gh, specs, { apply: true, sync });
	console.log(
		`issues created: ${result.created.length}, already migrated: ${result.skipped.length}, updated: ${result.updated.join(', ') || 'none'}`
	);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	await main();
}
