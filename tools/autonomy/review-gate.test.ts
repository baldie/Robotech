import { describe, expect, it } from 'vitest';
import {
	CARRY_MAX_MERGES,
	REVIEW_LEASE_MS,
	builtByLines,
	hunks,
	notCleanRefresh,
	planCarry,
	prDiffChange,
	type CarryCommit,
	type CarryDeps,
	type PrDiff,
	isAgentRef,
	latestReview,
	needsReview,
	reviewAllows,
	reviewRunning,
	reviewState,
	type ReviewStatus
} from './review-gate.ts';

const status = (over: Partial<ReviewStatus> = {}): ReviewStatus => ({
	id: 1,
	sha: 'head',
	context: 'review',
	state: 'success',
	creator: 'baldie',
	...over
});

describe('builtByLines', () => {
	it('reads the model and tier, bold or plain', () => {
		expect(builtByLines('x\nBuilt by: Claude Sonnet 5.5 (Sonnet tier)\ny')).toEqual([
			{ model: 'Claude Sonnet 5.5', tier: 'Sonnet' }
		]);
		expect(builtByLines('**Built by:** Claude Haiku 5.5 (Haiku tier)')).toEqual([
			{ model: 'Claude Haiku 5.5', tier: 'Haiku' }
		]);
		expect(builtByLines('Built by: Claude Opus 5.5')).toEqual([
			{ model: 'Claude Opus 5.5', tier: null }
		]);
	});

	it('ignores a line quoted in code', () => {
		const body =
			'Each PR states `Built by: <model>`.\n```\nBuilt by: Claude Haiku 5.5 (Haiku tier)\n```';
		expect(builtByLines(body)).toEqual([]);
	});
});

describe('needsReview (#1424)', () => {
	const opus = 'Built by: Claude Opus 5.5 (Opus tier)';
	it('Opus and equivalent frontier models outside src/core: no review', () => {
		for (const body of [
			opus,
			'Built by: Gemini Neon (Frontier tier)',
			'Built by: Gemini Neon (Neon tier)',
			'Built by: Gemini Carbon (Carbon tier)',
			'Built by: Gemini 2.5 Pro (Pro tier)',
			'Built by: GPT-5 (GPT-5 tier)',
			'Built by: OpenAI Codex (Codex tier)',
			'Built by: Gemini Neon',
			'Built by: GPT-5.2'
		]) {
			expect(needsReview({ body, headRef: 'issue-1', paths: ['tools/a.ts'] }), body).toEqual({
				needed: false,
				why: []
			});
		}
	});

	it('lighter/fast tiers and generic provider names still need review', () => {
		for (const [body, expected] of [
			['Built by: Claude Sonnet 5.5 (Sonnet tier)', 'built by Sonnet tier'],
			['Built by: Claude Haiku 5.5 (Haiku tier)', 'built by Haiku tier'],
			['Built by: Gemini Hydrogen (Hydrogen tier)', 'built by Hydrogen tier'],
			['Built by: Gemini 2.5 Flash (Flash tier)', 'built by Flash tier'],
			['Built by: GPT-5 Mini (Mini tier)', 'built by Mini tier'],
			['Built by: GPT-5 Mini', 'built by GPT-5 Mini'],
			['Built by: OpenAI', 'built by OpenAI'],
			['Built by: Gemini', 'built by Gemini']
		] as const) {
			expect(needsReview({ body, headRef: 'issue-1', paths: ['src/ui/a.ts'] }), body).toEqual({
				needed: true,
				why: [expected]
			});
		}
	});

	it('any PR touching src/core needs review, from any model or branch', () => {
		expect(needsReview({ body: opus, headRef: 'issue-1', paths: ['src/core/run.ts'] })).toEqual({
			needed: true,
			why: ['touches src/core']
		});
		expect(
			needsReview({
				body: 'Built by: Gemini Neon (Frontier tier)',
				headRef: 'issue-1',
				paths: ['src/core/run.ts']
			})
		).toEqual({
			needed: true,
			why: ['touches src/core']
		});
		expect(needsReview({ body: '', headRef: 'fix-thing', paths: ['src/core/x.ts'] }).needed).toBe(
			true
		);
	});

	it('an agent PR with no Built by line needs review; a non-agent branch does not', () => {
		for (const headRef of [
			'claude/x',
			'keel/daily-audit-2026-12-19',
			'codex/traversal-2112',
			'lark/ideas-2026-12-19',
			'mach/sweep-fix'
		]) {
			expect(isAgentRef(headRef)).toBe(true);
			expect(needsReview({ body: 'Closes #3', headRef, paths: [] }).why).toEqual([
				'no Built by line'
			]);
		}
		expect(isAgentRef('my-branch')).toBe(false);
		expect(needsReview({ body: 'Closes #3', headRef: 'my-branch', paths: [] }).needed).toBe(false);
	});

	it('one non-Opus line among several is enough', () => {
		const body = `${opus}\nBuilt by: Claude Haiku 5.5 (Haiku tier)`;
		expect(needsReview({ body, headRef: 'issue-1', paths: [] }).why).toEqual([
			'built by Haiku tier'
		]);
	});
});

describe('the review record', () => {
	it('passed on the head commit', () => {
		expect(reviewState([status()], 'head')).toBe('passed');
	});

	it('a pass on an older head is not enough', () => {
		expect(reviewState([status({ sha: 'older' })], 'head')).toBe('none');
	});

	it('changes requested: failure or error, the latest status winning', () => {
		expect(reviewState([status({ id: 1 }), status({ id: 2, state: 'failure' })], 'head')).toBe(
			'changes'
		);
		expect(reviewState([status({ id: 3, state: 'error' })], 'head')).toBe('changes');
		expect(reviewState([status({ id: 2, state: 'failure' }), status({ id: 3 })], 'head')).toBe(
			'passed'
		);
	});

	it('ignores other contexts and untrusted setters', () => {
		expect(reviewState([status({ context: 'ci' })], 'head')).toBe('none');
		expect(reviewState([status({ creator: 'stranger' })], 'head')).toBe('none');
		expect(reviewState([status({ creator: null })], 'head')).toBe('none');
		expect(
			latestReview(
				[
					status({ id: 9, creator: 'stranger', state: 'success' }),
					status({ id: 2, state: 'failure' })
				],
				'head'
			)?.id
		).toBe(2);
		expect(reviewState([status({ creator: 'robotech-runner[bot]' })], 'head')).toBe('passed');
	});

	it('a pending review is running until its lease runs out', () => {
		const at = '2026-12-14T12:00:00Z';
		const s = [status({ state: 'pending', createdAt: at })];
		expect(reviewState(s, 'head')).toBe('pending');
		expect(reviewRunning(s, 'head', new Date(Date.parse(at) + 60_000))).toBe(true);
		expect(reviewRunning(s, 'head', new Date(Date.parse(at) + REVIEW_LEASE_MS))).toBe(false);
	});

	it('reviewAllows passes only a passed review, and fails closed on null', () => {
		const g = (state: 'passed' | 'changes' | 'pending' | 'none' | null) => ({
			needed: true,
			why: ['touches src/core'],
			state
		});
		expect(reviewAllows(g('passed')).ok).toBe(true);
		for (const s of ['changes', 'pending', 'none', null] as const) {
			expect(reviewAllows(g(s)).ok).toBe(false);
		}
		expect(reviewAllows({ needed: false, why: [], state: null }).ok).toBe(true);
	});
});

// --- Carrying a Pass across a clean main refresh (#2438) --------------------

const MAIN1 = 'aaaa111aaaa111aaaa111aaaa111aaaa111aaaa';
const MAIN2 = 'bbbb222bbbb222bbbb222bbbb222bbbb222bbbb';
const NOT_MAIN = 'cccc333cccc333cccc333cccc333cccc333cccc';

const refresh = (sha: string, parent: string, main = MAIN1): CarryCommit => ({
	sha,
	parents: [parent, main],
	message: `Merge main (${main.slice(0, 7)}) into issue-7 (pr:refresh, #1189)`
});

const PATCH = '@@ -10,3 +10,4 @@ export function f() {\n a\n+b\n c';
const diff = (over: Partial<PrDiff> = {}): PrDiff => ({
	complete: true,
	files: [
		{ filename: 'src/core/a.ts', status: 'modified', blobSha: 'blob-a', patch: PATCH },
		{ filename: 'tools/visual/baselines/linux/x.png', status: 'modified', blobSha: 'png-1' }
	],
	...over
});

const pass = (sha: string, over: Partial<ReviewStatus> = {}): ReviewStatus =>
	status({ sha, targetUrl: 'https://example.test/review', ...over });

/** Fake reads: commits by sha, statuses by sha, main's ancestry, diffs by sha. */
function carryDeps(o: {
	commits: CarryCommit[];
	statuses?: ReviewStatus[];
	main?: string[];
	diffs?: Record<string, PrDiff>;
}): CarryDeps & { reads: string[] } {
	const reads: string[] = [];
	const main = o.main ?? [MAIN1, MAIN2];
	return {
		reads,
		async commit(sha) {
			reads.push(`commit ${sha}`);
			const c = o.commits.find((x) => x.sha === sha);
			if (!c) throw new Error(`no commit ${sha}`);
			return c;
		},
		async reviewStatuses(sha) {
			return (o.statuses ?? []).filter((s) => s.sha === sha);
		},
		async inMain(sha) {
			return main.includes(sha);
		},
		async prDiff(sha) {
			reads.push(`diff ${sha}`);
			const d = o.diffs?.[sha];
			if (!d) throw new Error(`no diff ${sha}`);
			return d;
		}
	};
}

describe('notCleanRefresh (#2438)', () => {
	it('passes a merge the refresh made, in either message form', () => {
		expect(notCleanRefresh(refresh('h', 'p'), true)).toBeNull();
		const origin = {
			sha: 'h',
			parents: ['p', MAIN1],
			message: 'Merge origin/main into issue-7 (pr:refresh, #1189)'
		};
		expect(notCleanRefresh(origin, true)).toBeNull();
		const retried = {
			...refresh('h', 'p'),
			message: `${refresh('h', 'p').message}\n\nci:fast timed out under load on a.test.ts; each passed alone (#1356).`
		};
		expect(notCleanRefresh(retried, true)).toBeNull();
	});

	it('refuses a plain commit: a new edit or a re-accepted baseline', () => {
		const reaccept = {
			sha: 'h',
			parents: ['p'],
			message: 'Re-accept city-street after merging main (pr:refresh, #1189)'
		};
		expect(notCleanRefresh(reaccept, true)).toBe('a commit, not a merge');
	});

	it('refuses a merge a builder resolved by hand', () => {
		const byHand = {
			sha: 'h',
			parents: ['p', MAIN1],
			message: 'Merge main into issue-7: keep both'
		};
		expect(notCleanRefresh(byHand, true)).toBe('a merge the refresh did not make');
		const branch = {
			sha: 'h',
			parents: ['p', 'q'],
			message: "Merge remote-tracking branch 'origin/issue-7' into issue-7"
		};
		expect(notCleanRefresh(branch, true)).toBe('a merge the refresh did not make');
	});

	it('refuses a refresh that resolved files without a builder', () => {
		const resolved = {
			...refresh('h', 'p'),
			message: `${refresh('h', 'p').message}\n\nResolved without a builder:\n- Taste.md`
		};
		expect(notCleanRefresh(resolved, true)).toBe('a merge with files resolved without a builder');
	});

	it('refuses a merge of anything but main', () => {
		expect(notCleanRefresh(refresh('h', 'p'), false)).toBe('a merge of something not on main');
		const named = { ...refresh('h', 'p'), parents: ['p', NOT_MAIN] };
		expect(notCleanRefresh(named, true)).toMatch(/names main aaaa111, not its parent cccc333/);
		expect(notCleanRefresh({ ...refresh('h', 'p'), parents: ['p', MAIN1, MAIN2] }, true)).toBe(
			'an octopus merge'
		);
	});
});

describe('prDiffChange (#2438)', () => {
	it('the same diff, hunks moved by main elsewhere in the file, is the same', () => {
		expect(prDiffChange(diff(), diff())).toBeNull();
		const moved = diff({
			files: [
				{
					...diff().files[0]!,
					blobSha: 'blob-a2',
					patch: PATCH.replace('-10,3 +10,4', '-14,3 +14,4')
				},
				diff().files[1]!
			]
		});
		expect(prDiffChange(diff(), moved)).toBeNull();
		expect(hunks(PATCH)).toBe(hunks(moved.files[0]!.patch!));
	});

	it('a changed line, a changed context line, or another file is a change', () => {
		const edited = (patch: string) =>
			diff({ files: [{ ...diff().files[0]!, patch }, diff().files[1]!] });
		expect(prDiffChange(diff(), edited(PATCH.replace('+b', '+B')))).toMatch(/different patch/);
		expect(prDiffChange(diff(), edited(PATCH.replace(' c', ' main-c')))).toMatch(/different patch/);
		const more = diff({
			files: [...diff().files, { filename: 'b.ts', status: 'added', blobSha: 'b', patch: '+x' }]
		});
		expect(prDiffChange(diff(), more)).toBe('2 changed files became 3');
	});

	it('a baseline taken from main (a new blob, or gone from the diff) is a change', () => {
		const taken = diff({ files: [diff().files[0]!, { ...diff().files[1]!, blobSha: 'png-main' }] });
		expect(prDiffChange(diff(), taken)).toMatch(/x\.png differs/);
		const dropped = diff({ files: [diff().files[0]!] });
		expect(prDiffChange(diff(), dropped)).toBe('2 changed files became 1');
	});

	it('doubt is a change: a cut-short list, an empty diff, a missing blob or patch', () => {
		expect(prDiffChange(diff(), diff({ complete: false }))).toBe('a diff too large to compare');
		expect(prDiffChange(diff({ files: [] }), diff({ files: [] }))).toBe('an empty diff');
		const noBlob = diff({ files: [diff().files[0]!, { ...diff().files[1]!, blobSha: null }] });
		expect(prDiffChange(noBlob, noBlob)).toMatch(/no blob/);
		const noPatch = diff({ files: [{ ...diff().files[0]!, patch: null }, diff().files[1]!] });
		expect(prDiffChange(diff(), noPatch)).toMatch(/patch at only one head/);
	});
});

describe('planCarry (#2438)', () => {
	it('a clean main-only refresh keeps the Pass, naming the passed sha', async () => {
		const deps = carryDeps({
			commits: [refresh('head', 'passed')],
			statuses: [pass('passed')],
			diffs: { passed: diff(), head: diff() }
		});
		const plan = await planCarry(deps, 'head');
		expect(plan).toMatchObject({ carry: true, from: 'passed', merges: ['head'] });
		if (plan.carry) {
			expect(plan.description).toBe(
				'Pass carried from passed: 1 main-only merge, same diff (#2438)'
			);
			expect(plan.description.length).toBeLessThanOrEqual(140);
			expect(plan.source.targetUrl).toBe('https://example.test/review');
		}
	});

	it('carries across two clean refreshes in a row', async () => {
		const deps = carryDeps({
			commits: [refresh('head', 'mid', MAIN2), refresh('mid', 'passed', MAIN1)],
			statuses: [pass('passed')],
			diffs: { passed: diff(), head: diff() }
		});
		expect(await planCarry(deps, 'head')).toMatchObject({ carry: true, merges: ['head', 'mid'] });
	});

	it('a conflict-resolved merge does not', async () => {
		const deps = carryDeps({
			commits: [
				{
					sha: 'head',
					parents: ['passed', MAIN1],
					message: 'Merge main into issue-7: fix the clash'
				}
			],
			statuses: [pass('passed')],
			diffs: { passed: diff(), head: diff() }
		});
		expect(await planCarry(deps, 'head')).toEqual({
			carry: false,
			reason: 'head is a merge the refresh did not make'
		});
	});

	it('a refresh merge whose resolution changed the PR diff does not, whatever its message', async () => {
		const changed = diff({
			files: [{ ...diff().files[0]!, patch: PATCH.replace('+b', '+b2') }, diff().files[1]!]
		});
		const deps = carryDeps({
			commits: [refresh('head', 'passed')],
			statuses: [pass('passed')],
			diffs: { passed: diff(), head: changed }
		});
		expect(await planCarry(deps, 'head')).toMatchObject({
			carry: false,
			reason: expect.stringMatching(
				/diff changed since passed: src\/core\/a\.ts has a different patch/
			)
		});
	});

	it('a re-accepted baseline does not', async () => {
		const deps = carryDeps({
			commits: [
				{
					sha: 'head',
					parents: ['merge'],
					message: 'Re-accept city-street after merging main (pr:refresh, #1189)'
				},
				refresh('merge', 'passed')
			],
			statuses: [pass('passed')],
			diffs: { passed: diff(), head: diff() }
		});
		expect(await planCarry(deps, 'head')).toEqual({
			carry: false,
			reason: 'head is a commit, not a merge'
		});
	});

	it('a new commit does not, even under a later clean refresh', async () => {
		const deps = carryDeps({
			commits: [
				refresh('head', 'edit'),
				{ sha: 'edit', parents: ['passed'], message: 'Tweak the thing (#7)' }
			],
			statuses: [pass('passed')],
			diffs: { passed: diff(), head: diff() }
		});
		expect(await planCarry(deps, 'head')).toEqual({
			carry: false,
			reason: 'edit is a commit, not a merge'
		});
	});

	it('a merge of a branch that is not main does not', async () => {
		const deps = carryDeps({
			commits: [refresh('head', 'passed', NOT_MAIN)],
			statuses: [pass('passed')],
			diffs: { passed: diff(), head: diff() }
		});
		expect(await planCarry(deps, 'head')).toEqual({
			carry: false,
			reason: 'head is a merge of something not on main'
		});
	});

	it('only a trusted Pass carries; changes requested or pending stops the walk', async () => {
		const base = { commits: [refresh('head', 'passed')], diffs: { passed: diff(), head: diff() } };
		expect(
			await planCarry(
				carryDeps({ ...base, statuses: [pass('passed', { creator: 'mallory' })] }),
				'head'
			)
		).toMatchObject({ carry: false });
		expect(
			await planCarry(
				carryDeps({ ...base, statuses: [pass('passed', { state: 'failure' })] }),
				'head'
			)
		).toEqual({
			carry: false,
			reason: 'the review on passed is failure'
		});
		expect(
			await planCarry(
				carryDeps({
					...base,
					statuses: [pass('passed'), pass('passed', { id: 2, state: 'pending' })]
				}),
				'head'
			)
		).toEqual({ carry: false, reason: 'the review on passed is pending' });
	});

	it('a head with its own review is left alone', async () => {
		const deps = carryDeps({
			commits: [refresh('head', 'passed')],
			statuses: [pass('passed'), pass('head', { state: 'failure' })],
			diffs: { passed: diff(), head: diff() }
		});
		expect(await planCarry(deps, 'head')).toEqual({
			carry: false,
			reason: 'the head has its own review (failure)'
		});
		expect(deps.reads).toEqual([]);
	});

	it('gives up after CARRY_MAX_MERGES refreshes and on any read that fails', async () => {
		const commits: CarryCommit[] = [];
		for (let i = 0; i <= CARRY_MAX_MERGES; i++) commits.push(refresh(`m${i}`, `m${i + 1}`));
		const far = carryDeps({ commits, statuses: [pass(`m${CARRY_MAX_MERGES + 1}`)] });
		expect(await planCarry(far, 'm0')).toEqual({
			carry: false,
			reason: `no review within ${CARRY_MAX_MERGES} refresh merges`
		});
		const unread = carryDeps({ commits: [refresh('head', 'passed')], statuses: [pass('passed')] });
		expect(await planCarry(unread, 'head')).toEqual({
			carry: false,
			reason: 'could not check, no diff passed'
		});
	});

	// The two repeat reviews #2438 names (#1943, 2026-12-21), replayed from
	// their recorded commits. Neither was a clean main-only refresh, so the
	// strict rule rightly sends both to a fresh review.
	it('replays #2341 (5e2872f → c4a8c8c): a re-accept on top of a resolving refresh, refused', async () => {
		const P = '5e2872f';
		const commits: CarryCommit[] = [
			{
				sha: 'c4a8c8c',
				parents: ['9969702'],
				message:
					'Re-accept city-bunkerstair, city-checkpoint, city-depot, city-guardian, city-roofs, city-street, city-towers after merging main (pr:refresh, #1189)\n\nCI renders from run 50747006676; this PR had accepted each shot before.'
			},
			{
				sha: '9969702',
				parents: ['61e5472', '7ef6805'],
				message: 'Merge origin/main into issue-2312 (pr:refresh, #1189)'
			},
			{
				sha: '61e5472',
				parents: [P, '7ad325f'],
				message:
					'Merge main (7ad325f) into issue-2312 (pr:refresh, #1189)\n\nResolved without a builder:\n- tools/visual/baselines/linux/city-street.png'
			}
		];
		const main = ['7ef6805', '7ad325f'];
		expect(await planCarry(carryDeps({ commits, main, statuses: [pass(P)] }), 'c4a8c8c')).toEqual({
			carry: false,
			reason: 'c4a8c8c is a commit, not a merge'
		});
		// Without the re-accept, the refresh that took main's shots still refuses.
		expect(await planCarry(carryDeps({ commits, main, statuses: [pass(P)] }), '9969702')).toEqual({
			carry: false,
			reason: '61e5472 is a merge with files resolved without a builder'
		});
	});

	it('replays #2260 (95b2b87 → 8d0e6e4): a conflict resolved by hand, refused', async () => {
		const commits: CarryCommit[] = [
			{
				sha: '8d0e6e4',
				parents: ['95b2b87', '0d89809'],
				message:
					"Merge main into issue-2244: room protocol 9, park in #2348's poses\n\nMain's #2348 took MP_VERSION 8 for the pilot's `stance`, so this PR's\n`park` is version 9."
			}
		];
		const deps = carryDeps({ commits, main: ['0d89809'], statuses: [pass('95b2b87')] });
		expect(await planCarry(deps, '8d0e6e4')).toEqual({
			carry: false,
			reason: '8d0e6e4 is a merge the refresh did not make'
		});
	});
});

// --- Taste.md, CutList.md and CREDITS.md: only the PR's own lines count (#3857, #3880)

const NOTES = ['Taste.md', 'CutList.md', 'CREDITS.md'] as const;
/** The PR's entry in a list of notes, before main put another entry under it. */
const NOTE = '@@ -467,4 +467,6 @@ earned and lost.\n \n ## audio\n \n+- mine\n+\n - older';
/** The same entry after a clean refresh: main's entry is now the line below. */
const NOTE_BESIDE =
	'@@ -469,4 +469,6 @@ earned and lost.\n \n ## audio\n \n+- mine\n+\n - from main';

const noteDiff = (filename: string, patch: string, blobSha = 'note'): PrDiff =>
	diff({ files: [...diff().files, { filename, status: 'modified', blobSha, patch }] });

describe('a refresh that moved only the lines around a note (#3857)', () => {
	const carry = (before: PrDiff, after: PrDiff, head = refresh('head', 'passed')) =>
		planCarry(
			carryDeps({
				commits: [head],
				statuses: [pass('passed')],
				diffs: { passed: before, head: after }
			}),
			'head'
		);

	it.each(NOTES)('main adding an entry beside the one in %s keeps the Pass', async (file) => {
		const after = noteDiff(file, NOTE_BESIDE, 'note-2');
		expect(prDiffChange(noteDiff(file, NOTE), after)).toBeNull();
		expect(await carry(noteDiff(file, NOTE), after)).toMatchObject({
			carry: true,
			from: 'passed'
		});
	});

	it.each(NOTES)('two entries in %s that now share one hunk keep the Pass', (file) => {
		const apart = '@@ -5,2 +5,3 @@\n a\n+- one\n b\n@@ -40,2 +41,3 @@\n y\n-- old\n+- two\n z';
		const together = '@@ -5,3 +5,4 @@\n a\n+- one\n m\n-- old\n+- two\n z';
		expect(prDiffChange(noteDiff(file, apart), noteDiff(file, together))).toBeNull();
	});

	const own = '@@ -1,3 +1,4 @@\n a\n+- one\n+- two\n-- old\n z';
	it.each(
		NOTES.flatMap((file) =>
			[
				['changed', own.replace('+- one', '+- One')],
				['added', own.replace('+- two', '+- two\n+- three')],
				['removed', own.replace('+- two\n', '')],
				['reordered', own.replace('+- one\n+- two', '+- two\n+- one')],
				['no longer deleted', own.replace('-- old', ' - old')],
				['deleted instead of added', own.replace('+- one', '-- one')],
				['re-indented', own.replace('+- one', '+  - one')],
				['left without its newline', own.replace('-- old', '-- old\n\\ No newline at end of file')]
			].map(([what, patch]) => [file, what!, patch!] as const)
		)
	)("in %s, the PR's own line %s does not keep the Pass", async (file, _what, patch) => {
		expect(await carry(noteDiff(file, own), noteDiff(file, patch))).toEqual({
			carry: false,
			reason: `the PR's diff changed since passed: ${file} has a different patch`
		});
	});

	it.each(['\r', '\u2028'])('an edit after a stray %j inside the PR line is seen', (stray) => {
		const line = (end: string) => own.replace('+- one', `+- one${stray}${end}`);
		expect(prDiffChange(noteDiff('Taste.md', line('x')), noteDiff('Taste.md', line('y')))).toBe(
			'Taste.md has a different patch'
		);
	});

	it.each([
		'src/core/experiments.ts',
		'src/core/a2.ts',
		'Canon.md',
		'docs/Taste.md',
		'docs/CREDITS.md',
		'taste.md'
	])('a context-only change in %s does not keep the Pass', async (file) => {
		expect(await carry(noteDiff(file, NOTE), noteDiff(file, NOTE_BESIDE))).toEqual({
			carry: false,
			reason: `the PR's diff changed since passed: ${file} has a different patch`
		});
	});

	// #3880: a clean merge can add or drop an empty line beside the PR's entry.
	const blanks = [
		['added', own.replace('+- two', '+- two\n+')],
		['added, only spaces', own.replace('+- two', '+- two\n+  ')],
		['removed', own.replace('-- old', '-- old\n-')],
		[
			'added at the end, without its newline',
			own.replace('-- old\n z', '-- old\n+  \n\\ No newline at end of file')
		]
	] as const;

	it.each(NOTES.flatMap((file) => blanks.map(([what, patch]) => [file, what, patch] as const)))(
		'in %s, an empty line %s, coming or going, keeps the Pass',
		async (file, _what, patch) => {
			const kept = { carry: true, from: 'passed' };
			expect(await carry(noteDiff(file, own), noteDiff(file, patch))).toMatchObject(kept);
			expect(await carry(noteDiff(file, patch), noteDiff(file, own))).toMatchObject(kept);
		}
	);

	it.each(NOTES)('in %s, an empty line does not hide an edit beside it', (file) => {
		const edited = own.replace('+- two', '+\n+- Two');
		expect(prDiffChange(noteDiff(file, own), noteDiff(file, edited))).toBe(
			`${file} has a different patch`
		);
	});

	it.each(['src/core/experiments.ts', 'Canon.md', 'docs/CREDITS.md'])(
		'an empty line that comes or goes in %s does not keep the Pass',
		(file) => {
			for (const [, patch] of blanks) {
				const why = `${file} has a different patch`;
				expect(prDiffChange(noteDiff(file, own), noteDiff(file, patch))).toBe(why);
				expect(prDiffChange(noteDiff(file, patch), noteDiff(file, own))).toBe(why);
			}
		}
	);

	it('a note whose surroundings moved does not excuse another file that changed', async () => {
		const after = noteDiff('Taste.md', NOTE_BESIDE);
		after.files[0] = { ...after.files[0]!, patch: PATCH.replace(' c', ' main-c') };
		expect(await carry(noteDiff('Taste.md', NOTE), after)).toMatchObject({
			carry: false,
			reason: expect.stringMatching(/src\/core\/a\.ts has a different patch/)
		});
	});

	it.each(NOTES)('a refresh that resolved %s without a builder does not', async (file) => {
		const clean = refresh('head', 'passed');
		const resolved = {
			...clean,
			message: `${clean.message}\n\nResolved without a builder:\n- ${file}`
		};
		expect(await carry(noteDiff(file, NOTE), noteDiff(file, NOTE_BESIDE), resolved)).toEqual({
			carry: false,
			reason: 'head is a merge with files resolved without a builder'
		});
	});

	// The two Passes the merge sweep refused on 2026-12-29, replayed from their
	// recorded commits and Taste.md patches (each entry cut to its first words).
	it.each([
		{
			pr: '#3742',
			branch: 'issue-3467',
			from: 'b29ff76',
			head: 'f0e5679',
			main: 'f0f5d36',
			line: 469,
			entry: '- **[#3467] Rooftop birds bursting up on Earth'
		},
		{
			pr: '#3751',
			branch: 'issue-3468',
			from: 'e00c380',
			head: '91db6b6',
			main: 'a79cbfe',
			line: 470,
			entry: '- **[#3468] The low hum on foot on Earth'
		}
	])('replays $pr ($from → $head): kept', async ({ branch, from, head, main, line, entry }) => {
		const patch = (at: number, below: string[]) =>
			[
				`@@ -${at},6 +${at},8 @@ The constitution §2 says how a category is earned and lost.`,
				' ',
				' ## audio',
				' ',
				`+${entry}`,
				'+',
				...below.map((l) => ` - **[${l}]`)
			].join('\n');
		const deps = carryDeps({
			commits: [
				{
					sha: head,
					parents: [from, main],
					message: `Merge main (${main}) into ${branch} (pr:refresh, #1189)`
				}
			],
			main: [main],
			statuses: [pass(from)],
			diffs: {
				[from]: noteDiff('Taste.md', patch(467, ['#3457', '#3460', '#3448'])),
				[head]: noteDiff('Taste.md', patch(line, ['#3463', '#3457', '#3460']))
			}
		});
		expect(await planCarry(deps, head)).toMatchObject({ carry: true, from, merges: [head] });
	});

	// The two refused on 2026-12-29 at 20:57Z, replayed from their recorded
	// commits and patches (each line cut to its first words): main's row landed
	// beside the PR's in CREDITS.md, and #3751 lost an empty line in Taste.md.
	it.each([
		{
			pr: '#3751',
			branch: 'issue-3468',
			from: 'cfd6044',
			head: '691589d',
			credits: [
				`@@ -815,6 +815,7 @@ and the copyright lines stay in each file's name table.
 | The sandstorm's wind on Earth
 | Proximity mine planting and arming on Earth
 | The Cyclone's hum, Glass
+| The on-foot noticed hum on Earth
 | The Cyclone's tyres
 | The Invid's three voices
 | A round cracking past the ear`,
				`@@ -816,6 +816,7 @@ and the copyright lines stay in each file's name table.
 | Proximity mine planting and arming on Earth
 | Rooftop birds bursting up on Earth
 | The Cyclone's hum, Glass
+| The on-foot noticed hum on Earth
 | The Cyclone's tyres
 | The Invid's three voices
 | A round cracking past the ear`
			],
			taste: [
				`@@ -471,6 +471,8 @@ The constitution §2 says how a category is earned and lost.
 
 ## audio
 
+- **[#3468] The low hum on foot on Earth
+
 - **[#3461]
 - **[#3463]
 - **[#3457]`,
				`@@ -471,6 +471,7 @@ The constitution §2 says how a category is earned and lost.
 
 ## audio
 
+- **[#3468] The low hum on foot on Earth
 - **[#3467]
 
 - **[#3461]`
			]
		},
		{
			pr: '#3806',
			branch: 'issue-3689',
			from: '0c0fa87',
			head: '1cefcbf',
			credits: [
				`@@ -813,6 +813,7 @@ and the copyright lines stay in each file's name table.
 | Earth's spare garage door
 | The Flowers of Life on Earth
 | The sandstorm's wind on Earth
+| The Earth biome's background sound
 | Proximity mine planting and arming on Earth
 | The Cyclone's hum, Glass
 | The Cyclone's tyres`,
				`@@ -813,6 +813,7 @@ and the copyright lines stay in each file's name table.
 | Earth's spare garage door
 | The Flowers of Life on Earth
 | The sandstorm's wind on Earth
+| The Earth biome's background sound
 | Proximity mine planting and arming on Earth
 | Rooftop birds bursting up on Earth
 | The Cyclone's hum, Glass`
			],
			taste: [
				`@@ -471,6 +471,7 @@ The constitution §2 says how a category is earned and lost.
 
 ## audio
 
+- **[#3689] The Earth biome's background loop
 - **[#3461]
 - **[#3463]
 - **[#3457]`,
				`@@ -471,6 +471,7 @@ The constitution §2 says how a category is earned and lost.
 
 ## audio
 
+- **[#3689] The Earth biome's background loop
 - **[#3467]
 
 - **[#3461]`
			]
		}
	])('replays $pr ($from → $head): kept', async ({ branch, from, head, credits, taste }) => {
		const main = 'f262d7a';
		const at = (i: number): PrDiff => ({
			complete: true,
			files: [
				...noteDiff('CREDITS.md', credits[i]!, `credits-${i}`).files,
				{ filename: 'Taste.md', status: 'modified', blobSha: `taste-${i}`, patch: taste[i]! }
			]
		});
		const deps = carryDeps({
			commits: [
				{
					sha: head,
					parents: [from, main],
					message: `Merge main (${main}) into ${branch} (pr:refresh, #1189)`
				}
			],
			main: [main],
			statuses: [pass(from)],
			diffs: { [from]: at(0), [head]: at(1) }
		});
		expect(await planCarry(deps, head)).toMatchObject({ carry: true, from, merges: [head] });
	});
});
