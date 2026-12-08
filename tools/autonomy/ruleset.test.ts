// The ruleset David applies from ruleset-main.json must name the checks the
// workflows and the review helper really report, or auto-merge waits forever
// on a check nobody sends (#106).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP } from './app-token.ts';
import { CONTEXT } from './review-status.ts';

const ROOT = resolve(__dirname, '..', '..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');
/** GitHub Actions' app id: the source of every check a workflow job reports. */
const ACTIONS = 15368;

const ruleset = JSON.parse(read('tools/autonomy/ruleset-main.json')) as {
	rules: { type: string; parameters?: Record<string, unknown> }[];
};
const required = ruleset.rules.find((r) => r.type === 'required_status_checks')!.parameters!
	.required_status_checks as { context: string; integration_id: number }[];

function jobs(workflow: string): string[] {
	const yml = read(`.github/workflows/${workflow}.yml`);
	const body = yml.slice(yml.indexOf('\njobs:'));
	return [...body.matchAll(/^ {2}([\w-]+):\s*$/gm)].map((m) => m[1]!);
}

describe('ruleset-main.json', () => {
	it('requires ci, visual, path-guard and review', () => {
		expect(required.map((c) => c.context).sort()).toEqual(
			['ci', 'path-guard', 'review', 'visual'].sort()
		);
	});

	it('names checks the pull_request workflows really report', () => {
		const reported = [...jobs('ci'), ...jobs('path-guard')];
		for (const c of required.filter((c) => c.integration_id === ACTIONS)) {
			expect(reported).toContain(c.context);
		}
	});

	it('takes `review` only from the Robotech Runner app', () => {
		expect(required.find((c) => c.context === CONTEXT)?.integration_id).toBe(APP.appId);
	});

	it('does not demand an up-to-date branch, which would stall auto-merge', () => {
		const p = ruleset.rules.find((r) => r.type === 'required_status_checks')!.parameters!;
		expect(p.strict_required_status_checks_policy).toBe(false);
	});
});
