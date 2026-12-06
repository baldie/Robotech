import { describe, expect, it } from 'vitest';
import {
	MAX_BODY,
	mergeBoards,
	parseBoard,
	repairMojibake,
	toIssueSpec,
	type Card
} from './board.ts';

const FIXTURE = `<!-- This is a Kanban Board file created with MD Kanban extension -->
<!-- GitHub: https://github.com/jebakumarj/md-kanban -->

# Robotech Board

## Needs David

#### Pick a rung
<!-- id: task-1-0 -->
Which rung?

## To Do

#### Bare card
Some body.

## In Progress

#### Building
<!-- id: task-2-0 -->
Line one.

Line two.

## Done

#### Shipped
<!-- id: task-3-0 -->
`;

const card = (over: Partial<Card>): Card => ({
	id: 'task-9-0',
	title: 'T',
	body: 'B',
	column: 'To Do',
	...over
});

describe('parseBoard', () => {
	it('reads every card with its column, id and trimmed body', () => {
		const cards = parseBoard(FIXTURE);
		expect(cards).toEqual([
			{ id: 'task-1-0', title: 'Pick a rung', body: 'Which rung?', column: 'Needs David' },
			{ id: null, title: 'Bare card', body: 'Some body.', column: 'To Do' },
			{ id: 'task-2-0', title: 'Building', body: 'Line one.\n\nLine two.', column: 'In Progress' },
			{ id: 'task-3-0', title: 'Shipped', body: '', column: 'Done' }
		]);
	});
});

describe('mergeBoards', () => {
	it('keeps the first occurrence of an id, from the most advanced board', () => {
		const a1 = card({ id: 'x', body: 'newer' });
		const a2 = card({ id: 'x', body: 'older' });
		const b = card({ id: 'y' });
		expect(mergeBoards([[a1], [a2, b]])).toEqual([a1, b]);
	});

	it('dedupes id-less cards by exact title', () => {
		const one = card({ id: null, title: 'Same', body: '1' });
		const two = card({ id: null, title: 'Same', body: '2' });
		expect(mergeBoards([[one], [two]])).toEqual([one]);
	});
});

describe('toIssueSpec', () => {
	it.each([
		['To Do', ['task'], false],
		['In Progress', ['task', 'in-progress'], false],
		['Needs David', ['decision'], false],
		['Done', ['task'], true]
	] as const)('maps %s', (column, labels, closed) => {
		const spec = toIssueSpec(card({ column }));
		expect(spec.labels).toEqual(labels);
		expect(spec.closed).toBe(closed);
	});

	it('marks the body with its key and origin', () => {
		const spec = toIssueSpec(card({ id: 'task-7-1', column: 'To Do' }));
		expect(spec.key).toBe('task-7-1');
		expect(spec.body).toContain('Migrated from Robotech.kanban.md (column: To Do).');
		expect(spec.body.endsWith('<!-- kanban-id: task-7-1 -->')).toBe(true);
	});

	it('keys id-less cards by title', () => {
		expect(toIssueSpec(card({ id: null, title: 'Bare card' })).key).toBe('title:Bare card');
	});

	it('truncates bodies past the GitHub limit and says so', () => {
		const spec = toIssueSpec(card({ body: 'x'.repeat(70_000) }));
		expect(spec.body.length).toBeLessThanOrEqual(MAX_BODY);
		expect(spec.body).toContain(
			'(truncated in migration; full text in git history of Robotech.kanban.md)'
		);
		expect(spec.body.endsWith('<!-- kanban-id: task-9-0 -->')).toBe(true);
	});

	it('repairs mojibake in title and body', () => {
		const spec = toIssueSpec(card({ title: 'a â€” b', body: 'c â€” d' }));
		expect(spec.title).toBe('a — b');
		expect(spec.body).toContain('c — d');
	});
});

describe('repairMojibake', () => {
	it('re-decodes UTF-8 read as cp1252', () => {
		expect(repairMojibake('a â€” b')).toBe('a — b');
		expect(repairMojibake('â‰ˆ 0')).toBe('≈ 0');
	});

	it('leaves clean text alone, including real accented characters', () => {
		expect(repairMojibake('Meltrandi — café ≈ ok')).toBe('Meltrandi — café ≈ ok');
	});
});
