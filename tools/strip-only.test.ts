// The workflows run these scripts with bare `node`, which only strips types:
// parameter properties, enums and namespaces crash it before the script
// starts (the release gate died that way after #122). Vitest transpiles, so
// nothing else would notice. Walk each entry's relative imports and strip them
// the way Node does.
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');
const ENTRIES = [
	'tools/release/plan.ts',
	'tools/autonomy/merge-sweep.ts',
	'tools/autonomy/nudge.ts',
	'tools/autonomy/sweep-refresh.ts',
	'tools/autonomy/verdict.ts',
	'tools/ci/scope.ts'
];
/** Run by relay-deploy.yml once its change from #2602 is applied; safe to list before. */
const RELAY_ENTRY = 'tools/release/relay-deploy.ts';

function closure(entry: string): string[] {
	const seen = new Set<string>();
	const stack = [resolve(ROOT, entry)];
	while (stack.length) {
		const file = stack.pop()!;
		if (seen.has(file)) continue;
		seen.add(file);
		const src = readFileSync(file, 'utf8');
		for (const m of src.matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
			stack.push(resolve(dirname(file), m[1]!));
		}
	}
	return [...seen];
}

describe('scripts the workflows run with bare node', () => {
	it('lists the workflow entries', () => {
		const yml = ['ci', 'decision-verdict', 'merge-sweep', 'nudge', 'release']
			.map((w) => {
				try {
					return readFileSync(resolve(ROOT, `.github/workflows/${w}.yml`), 'utf8');
				} catch {
					return '';
				}
			})
			.join('\n');
		const run = [...yml.matchAll(/node --no-warnings (\S+\.ts)/g)].map((m) => m[1]);
		expect([...new Set(run)].sort()).toEqual([...ENTRIES].sort());
	});

	for (const entry of [...ENTRIES, RELAY_ENTRY]) {
		it(`${entry} and its imports survive strip-only mode`, () => {
			for (const file of closure(entry)) {
				expect(
					() => stripTypeScriptTypes(readFileSync(file, 'utf8'), { mode: 'strip' }),
					file
				).not.toThrow();
			}
		});
	}
});
