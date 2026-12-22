import { describe, expect, it } from 'vitest';
import {
	BUG_LABEL,
	SHOT_RULE_MARK,
	closedIssues,
	noShotReason,
	shotNoted,
	shotRule,
	shotRuleComment,
	shotUrls
} from './shot-rule.ts';

const REPO = 'baldie/Robotech';
const SHOT = `https://raw.githubusercontent.com/${REPO}/decision-media/shots/2026-12-15/boss-before.png`;

describe('shotRule (#1444)', () => {
	it('lets a bug PR with a decision-media shot merge', () => {
		const body = `Closes #12\n\nBefore: ![before](${SHOT})\nAfter: ${SHOT.replace('before', 'after')}`;
		expect(shotRule({ body, bugIssues: [12], repo: REPO })).toMatchObject({
			ok: true,
			missing: false
		});
	});

	it('lets a bug PR with a No shot: line merge', () => {
		const body = 'Fixes #12\n\nNo shot: sound only, the overheat cue was late';
		const got = shotRule({ body, bugIssues: [12], repo: REPO });
		expect(got).toMatchObject({ ok: true, missing: false });
		expect(got.reason).toMatch(/sound only/);
	});

	it('holds a bug PR with neither, and says what is missing', () => {
		const body = 'Closes #12\n\nBuilt by: Claude Opus 5.5 (Opus tier)';
		const got = shotRule({ body, bugIssues: [12], repo: REPO });
		expect(got).toMatchObject({ ok: false, missing: true });
		expect(got.reason).toMatch(/#12/);
	});

	it('does not ask a PR that closes no bug for shots', () => {
		const body = 'Closes #40\n\nBuilt by: Claude Opus 5.5 (Opus tier)';
		expect(shotRule({ body, bugIssues: [], repo: REPO })).toMatchObject({
			ok: true,
			missing: false
		});
	});

	it('counts neither a shot from another branch or repo nor a placeholder No shot: line', () => {
		const main = `https://raw.githubusercontent.com/${REPO}/main/shots/x.png`;
		const other = 'https://raw.githubusercontent.com/someone/else/decision-media/x.png';
		for (const body of [
			main,
			other,
			'No shot: <one-line reason>',
			'No shot:',
			'```\nNo shot: x\n```'
		]) {
			expect(shotRule({ body, bugIssues: [3], repo: REPO }).ok, body).toBe(false);
		}
	});
});

describe('closedIssues', () => {
	it('reads every closing keyword, this repo only, outside code', () => {
		const body = [
			'Closes #1444',
			'fixes: #7 and resolved baldie/robotech#8',
			'Fix https://github.com/baldie/Robotech/issues/9',
			'Closes other/repo#10',
			'See #11',
			'`Closes #12`',
			'```\nFixes #13\n```'
		].join('\n');
		expect(closedIssues(body, REPO)).toEqual([7, 8, 9, 1444]);
	});
});

describe('shotUrls and noShotReason', () => {
	it('finds raw and blob decision-media links', () => {
		const blob = `https://github.com/${REPO}/blob/decision-media/shots/a.png`;
		expect(shotUrls(`a ${SHOT} b (${blob})`, REPO)).toEqual([SHOT, blob]);
	});
	it('reads a No shot: line in a list or bold', () => {
		expect(noShotReason('- **No shot:** enemy design')).toBe('enemy design');
		expect(noShotReason('no shot: timing race')).toBe('timing race');
	});
});

describe('the comment', () => {
	it('names the bugs, the rule and carries its marker once', () => {
		const c = shotRuleComment([12]);
		expect(c).toContain(SHOT_RULE_MARK);
		expect(c).toMatch(/#12/);
		expect(c).toMatch(/No shot:/);
		expect(c).toMatch(/--upload/);
		expect(shotNoted([{ body: 'hi' }, { body: c }])).toBe(true);
		expect(shotNoted([{ body: 'hi' }])).toBe(false);
	});
	it('uses the label the repo defines', () => {
		expect(BUG_LABEL).toBe('bug');
	});
});
