import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLOUD_FOOTER, DAVID_ID } from './agent-comment.ts';
import { plan, render, TRUSTED_AUTHORS } from './dispatch.ts';
import {
	cutRow,
	ideaDisposition,
	overtakenBy,
	plannedNotQueued,
	sliceDisposition,
	specSlices,
	type ClosedIdea
} from './planned.ts';
import { renderStatus } from './status.ts';

const APP = 'robotech-runner[bot]';

const idea = (number: number, over: Partial<ClosedIdea> = {}): ClosedIdea => ({
	number,
	title: `idea ${number}`,
	labels: ['idea', 'decided:a'],
	comments: [],
	reopened: false,
	closedByPr: false,
	...over
});

describe('ideaDisposition (#1293)', () => {
	it('flags an A verdict nobody reopened as not built', () => {
		expect(ideaDisposition(idea(1))).toEqual({ kind: 'not built', letter: 'a' });
	});

	it('flags a C verdict too', () => {
		expect(ideaDisposition(idea(1, { labels: ['idea', 'decided:c'] }))).toEqual({
			kind: 'not built',
			letter: 'c'
		});
	});

	it('leaves a B verdict and an unanswered card alone', () => {
		expect(ideaDisposition(idea(1, { labels: ['idea', 'decided:b'] })).kind).toBe(
			'not a build verdict'
		);
		expect(ideaDisposition(idea(1, { labels: ['idea'] })).kind).toBe('not a build verdict');
	});

	it('takes a reopened card as picked up', () => {
		expect(ideaDisposition(idea(1, { reopened: true })).kind).toBe('reopened');
	});

	it('takes a card a PR closed as built', () => {
		expect(ideaDisposition(idea(1, { closedByPr: true })).kind).toBe('closed by PR');
	});

	it('takes a trusted overtaken marker', () => {
		const d = ideaDisposition(
			idea(496, { comments: [{ author: APP, body: '<!-- overtaken: #755 -->' }] })
		);
		expect(d).toEqual({ kind: 'overtaken', by: 755, markedBy: 'agent' });
	});

	it('takes overtaken from the status comment (#1414), and not from a quote', () => {
		const body = renderStatus({ state: 'open', overtaken: 812 });
		const d = ideaDisposition(
			idea(496, { comments: [{ author: 'baldie', userId: DAVID_ID, body }] })
		);
		expect(d).toEqual({ kind: 'overtaken', by: 812, markedBy: 'agent' });
		const quoted = ideaDisposition(
			idea(496, { comments: [{ author: APP, body: 'mark it `<!-- overtaken: #755 -->`' }] })
		);
		expect(quoted.kind).toBe('not built');
	});

	it('ignores an overtaken marker from anyone but David or the app', () => {
		const d = ideaDisposition(
			idea(496, { comments: [{ author: 'stranger', body: '<!-- overtaken: #755 -->' }] })
		);
		expect(d.kind).toBe('not built');
	});
});

describe('overtakenBy', () => {
	it("calls David's own marker his", () => {
		expect(
			overtakenBy([{ author: 'baldie', userId: DAVID_ID, body: '<!-- overtaken: #9 -->' }])
		).toEqual({ by: 9, markedBy: 'David' });
	});

	it("never calls a cloud builder's comment under baldie David's, but counts it as an agent's", () => {
		const body = `<!-- overtaken: #755 -->\n\n${CLOUD_FOOTER}`;
		expect(overtakenBy([{ author: 'baldie', userId: DAVID_ID, body }])).toEqual({
			by: 755,
			markedBy: 'agent'
		});
		expect(
			overtakenBy([
				{ author: 'baldie', userId: DAVID_ID, viaApp: 'claude', body: '<!-- overtaken: #1 -->' }
			])?.markedBy
		).toBe('agent');
	});

	it('takes the last marker', () => {
		expect(
			overtakenBy([
				{ author: APP, body: '<!-- overtaken: #1 -->' },
				{ author: APP, body: '<!-- overtaken: #2 -->' }
			])?.by
		).toBe(2);
	});

	it('trusts the same authors as the dispatcher', () => {
		for (const author of TRUSTED_AUTHORS) {
			expect(overtakenBy([{ author, body: '<!-- overtaken: #3 -->' }])?.by).toBe(3);
		}
	});
});

const SPEC = [
	'# A spec',
	'### Slice 0. Groundwork (#10)',
	'Mentions #99 in passing.',
	'### Slice 1. Cars',
	'Cites #331 but has no ticket of its own.',
	'### Slice 2 (waits on E2). Towers',
	'### N3 Depots (#1212)',
	'### N4 Signs',
	'```',
	'### Slice 7. Inside a fence, not a heading',
	'```',
	'### Slices to come',
	'#### Slice 8. Too deep'
].join('\n');
const FILE = '2026-01-01-test-spec.md';
const CUT = [
	'| Date | Cut | Why | Revisit? |',
	'|---|---|---|---|',
	'| 2026-01-02 | Landmark towers (`2026-01-01-test-spec` slice 2) | Waits on E2. | Later |',
	'| 2026-01-02 | Slice 1 of some other spec | Not this one. | No |'
].join('\n');

describe('specSlices', () => {
	it('reads Slice and N headings, the issues in each heading only', () => {
		expect(specSlices(FILE, SPEC).map((s) => [s.label, s.line, s.issues])).toEqual([
			['Slice 0', 2, [10]],
			['Slice 1', 4, []],
			['Slice 2', 6, []],
			['N3', 7, [1212]],
			['N4', 8, []]
		]);
	});
});

describe('sliceDisposition', () => {
	const slices = specSlices(FILE, SPEC);
	const by = (label: string) =>
		sliceDisposition(
			slices.find((s) => s.label === label)!,
			CUT
		);

	it('ticketed when the heading names an issue', () => {
		expect(by('Slice 0')).toEqual({ kind: 'ticketed', issues: [10] });
		expect(by('N3')).toEqual({ kind: 'ticketed', issues: [1212] });
	});

	it('cut when a CutList row names the spec and the slice', () => {
		expect(by('Slice 2')).toEqual({ kind: 'cut' });
	});

	it('not filed otherwise, even when the section cites other issues', () => {
		expect(by('Slice 1')).toEqual({ kind: 'not filed' });
		expect(by('N4')).toEqual({ kind: 'not filed' });
	});

	it('a CutList row must name this spec', () => {
		expect(cutRow(slices[1]!, CUT)).toBeNull();
	});
});

describe('plannedNotQueued', () => {
	it('lists unbuilt verdicts, then unfiled slices', () => {
		const out = plannedNotQueued({
			ideas: [
				idea(496),
				idea(266, { reopened: true }),
				idea(300, { comments: [{ author: APP, body: '<!-- overtaken: #755 -->' }] }),
				idea(12, { labels: ['idea', 'decided:c'] })
			],
			specs: [{ file: FILE, text: SPEC }],
			cutList: CUT
		});
		expect(out.map((o) => [o.kind, o.number])).toEqual([
			['idea', 12],
			['idea', 496],
			['slice', null],
			['slice', null]
		]);
		expect(out[2]!.where).toBe(`docs/superpowers/specs/${FILE}:4 Slice 1. Cars`);
	});

	it('render shows the section', () => {
		const p = plan({
			issues: [],
			prs: [],
			open: new Set(),
			now: new Date('2026-12-14T00:00:00Z'),
			planned: plannedNotQueued({ ideas: [idea(496)], specs: [], cutList: '' })
		});
		const text = render(p);
		expect(text).toContain('Planned, not queued');
		expect(text).toContain('#496 idea 496');
		expect(render({ ...p, planned: [] })).toContain(
			'Planned, not queued (file or reopen each):\n  (none)'
		);
	});
});

describe('the specs in this repo (#1293)', () => {
	it("the city audit's slice headings all carry their issues", () => {
		const dir = 'docs/superpowers/specs/';
		const specs = readdirSync(dir)
			.filter((f) => f === '2026-12-12-city-upgrade-audit.md')
			.map((file) => ({ file, text: readFileSync(dir + file, 'utf8') }));
		expect(specs.length).toBe(1);
		expect(specSlices(specs[0]!.file, specs[0]!.text).length).toBe(10);
		const cutList = readFileSync('CutList.md', 'utf8');
		expect(plannedNotQueued({ ideas: [], specs, cutList })).toEqual([]);
	});
});
