import { describe, expect, it } from 'vitest';
import { LABELS, TASTE_CATEGORIES } from './labels.ts';

const REQUIRED = [
	'task',
	'idea',
	'decision',
	'blocking',
	'bug',
	'critical',
	'high',
	'medium',
	'low-priority',
	'playtest',
	'session',
	'taste-ref',
	'agent-proposed',
	'in-progress',
	'needs-attention',
	'stuck',
	'verdict-followup',
	'decided-by-critic',
	'release-blocked',
	'autonomy-control',
	'decided:a',
	'decided:b',
	'decided:c',
	'decided:d',
	'decided:e'
];

describe('LABELS', () => {
	it('has unique names', () => {
		const names = LABELS.map((l) => l.name);
		expect(new Set(names).size).toBe(names.length);
	});

	it('uses six-digit lowercase hex colours', () => {
		for (const l of LABELS) expect(l.color).toMatch(/^[0-9a-f]{6}$/);
	});

	it('contains every fixed kind and a taste label per category', () => {
		const names = LABELS.map((l) => l.name);
		for (const n of REQUIRED) expect(names).toContain(n);
		expect(TASTE_CATEGORIES).toEqual([
			'materials',
			'silhouettes',
			'ui',
			'colour-lighting',
			'audio',
			'pacing'
		]);
		for (const c of TASTE_CATEGORIES) expect(names).toContain(`taste:${c}`);
	});
});
