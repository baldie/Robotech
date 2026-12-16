import { describe, expect, it } from 'vitest';
import { cardNotVisible } from './card-visible.ts';
import { waitingOnDavid, type Issue } from './dispatch.ts';

const labels = ['Intruder shading', 'Final boss'];
const card = (
	body: string,
	ls = ['decision', 'taste:materials']
): Pick<Issue, 'labels' | 'body'> => ({
	labels: ls,
	body
});

describe('cardNotVisible (#1445)', () => {
	it('flags a taste card with no image and no toggle', () => {
		expect(cardNotVisible(card('A=smooth | B=flat'), labels)).toBe(true);
	});
	it('passes a card linking a decision-media image', () => {
		const body =
			'![opts](https://raw.githubusercontent.com/baldie/Robotech/decision-media/cards/1297.png)';
		expect(cardNotVisible(card(body), labels)).toBe(false);
	});
	it('flags a card that only links the image, or embeds an extensionless one (#1724)', () => {
		const u =
			'https://raw.githubusercontent.com/baldie/Robotech/decision-media/shots/2026-12-16/card';
		expect(cardNotVisible(card(`[opts](${u}.png)`), labels)).toBe(true);
		expect(cardNotVisible(card(`![opts](${u})`), labels)).toBe(true);
		expect(cardNotVisible(card(`![opts](${u}.png)`), labels)).toBe(false);
		expect(cardNotVisible(card(`![opts](${u}.JPG)`), labels)).toBe(false);
	});
	it('passes a card naming an existing EXPERIMENTS label with its path', () => {
		expect(cardNotVisible(card('Options → Experimental → Intruder shading'), labels)).toBe(false);
	});
	it('flags a card naming a label that does not exist', () => {
		expect(cardNotVisible(card('Options → Experimental → Pod gloss'), labels)).toBe(true);
	});
	it('ignores cards without a taste label, and non-cards', () => {
		expect(cardNotVisible(card('nothing', ['decision']), labels)).toBe(false);
		expect(cardNotVisible(card('nothing', ['task', 'taste:ui']), labels)).toBe(false);
	});
	it('marks the wait in waitingOnDavid', () => {
		const issues: Issue[] = [
			{
				number: 5,
				title: 't',
				author: 'baldie',
				labels: ['decision', 'taste:ui'],
				body: 'plain',
				comments: []
			}
		];
		const w = waitingOnDavid({ issues, prs: [], open: new Set(), now: new Date() });
		expect(w[0]?.notVisible).toBe(true);
	});
});
