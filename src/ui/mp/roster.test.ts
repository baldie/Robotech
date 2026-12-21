/**
 * The roster in the pause menu (#2241, spec sections 7.3 and 10, phase 3):
 * every seat with its name, Mute and Unmute as Tab-reachable buttons with
 * their player's name in the label, your own row with none.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RosterEntry } from '../../core/net/mp/messages';
import { drawRoster } from './roster';

interface FakeEl {
	tag: string;
	className: string;
	type: string;
	tabIndex: number;
	textContent: string;
	hidden: boolean;
	style: Record<string, string>;
	attrs: Record<string, string>;
	children: FakeEl[];
	listeners: Record<string, (() => void)[]>;
	setAttribute(name: string, value: string): void;
	addEventListener(type: string, fn: () => void): void;
	append(...els: FakeEl[]): void;
	replaceChildren(...els: FakeEl[]): void;
	remove(): void;
}
function el(tag: string): FakeEl {
	return {
		tag,
		className: '',
		type: '',
		tabIndex: 0,
		textContent: '',
		hidden: false,
		style: {},
		attrs: {},
		children: [],
		listeners: {},
		setAttribute(name, value) {
			this.attrs[name] = value;
		},
		addEventListener(type, fn) {
			(this.listeners[type] ??= []).push(fn);
		},
		append(...els) {
			this.children.push(...els);
		},
		replaceChildren(...els) {
			this.children = [...els];
		},
		remove() {}
	};
}
const all = (e: FakeEl): FakeEl[] => [e, ...e.children.flatMap(all)];
const text = (e: FakeEl): string =>
	e.attrs['aria-hidden'] === 'true' ? '' : e.textContent + e.children.map(text).join('');
const buttonsIn = (e: FakeEl) => all(e).filter((c) => c.tag === 'button');
const click = (b: FakeEl) => b.listeners['click']!.forEach((fn) => fn());

afterEach(() => vi.unstubAllGlobals());

const ROSTER: RosterEntry[] = [
	{ id: 0, name: 'Rick', colour: '#e8413a' },
	{ id: 1, name: 'Lisa', colour: '#3d7bff' },
	{ id: 2, name: 'Max', colour: '#2fbf5a', held: true }
];

function drawn(you: number, muted: number[] = []) {
	vi.stubGlobal('document', { createElement: el });
	const list = el('ul');
	const toggled: number[] = [];
	drawRoster(list as unknown as HTMLElement, ROSTER, you, new Set(muted), (id) => toggled.push(id));
	return { list, toggled };
}

describe('the roster in the pause menu (#2241, spec section 7.3)', () => {
	it('lists every seat with its name and a dot of its colour', () => {
		const { list } = drawn(0);
		expect(list.children).toHaveLength(3);
		expect(list.children.map((row) => row.tag)).toEqual(['li', 'li', 'li']);
		list.children.forEach((row, i) => {
			expect(text(row)).toContain(ROSTER[i]!.name);
			const dot = all(row).find((c) => c.className === 'mp-roster-dot');
			expect(dot?.style['background']).toBe(ROSTER[i]!.colour);
			expect(dot?.attrs['aria-hidden']).toBe('true');
		});
	});

	it('you are on it, without a button', () => {
		const { list } = drawn(1);
		expect(list.children).toHaveLength(3);
		const mine = list.children[1]!;
		expect(text(mine)).toContain('Lisa');
		expect(text(mine)).toContain('you');
		expect(buttonsIn(mine)).toEqual([]);
		expect(buttonsIn(list)).toHaveLength(2);
	});

	it('Mute and Unmute are plain, Tab-reachable buttons with their player’s name in the label', () => {
		const { list } = drawn(0, [2]);
		expect(buttonsIn(list)).toHaveLength(2);
		const [lisa, max] = buttonsIn(list);
		for (const b of [lisa!, max!]) {
			expect(b.type).toBe('button');
			expect(b.tabIndex).toBeGreaterThanOrEqual(0);
		}
		expect(lisa!.textContent).toBe('Mute');
		expect(lisa!.attrs['aria-label']).toBe('Mute Lisa');
		expect(max!.textContent).toBe('Unmute');
		expect(max!.attrs['aria-label']).toBe('Unmute Max');
	});

	it('a press toggles that player', () => {
		const { list, toggled } = drawn(0);
		expect(buttonsIn(list)).toHaveLength(2);
		const [lisa, max] = buttonsIn(list);
		click(max!);
		click(lisa!);
		expect(toggled).toEqual([2, 1]);
	});

	it('drawn again it keeps its rows and buttons (focus stays put), and follows the mute', () => {
		vi.stubGlobal('document', { createElement: el });
		const list = el('ul');
		const toggled: number[] = [];
		const toggle = (id: number) => toggled.push(id);
		drawRoster(list as unknown as HTMLElement, ROSTER, 0, new Set(), toggle);
		const before = buttonsIn(list);
		drawRoster(list as unknown as HTMLElement, ROSTER, 0, new Set([1]), toggle);
		const after = buttonsIn(list);
		expect(after).toHaveLength(2);
		expect(after[0]).toBe(before[0]);
		expect(after[0]!.textContent).toBe('Unmute');
		expect(after[0]!.attrs['aria-label']).toBe('Unmute Lisa');
		click(after[0]!);
		expect(toggled).toEqual([1]);
	});

	it('a seat that leaves loses its row; one that joins gets one', () => {
		vi.stubGlobal('document', { createElement: el });
		const list = el('ul');
		drawRoster(list as unknown as HTMLElement, ROSTER, 0, new Set(), () => {});
		drawRoster(
			list as unknown as HTMLElement,
			[ROSTER[0]!, ROSTER[2]!, { id: 4, name: 'Claudia', colour: '#ffd23f' }],
			0,
			new Set(),
			() => {}
		);
		expect(
			list.children.map((r) => all(r).find((c) => c.className === 'mp-roster-name')?.textContent)
		).toEqual(['Rick (you)', 'Max', 'Claudia']);
	});

	it('names are only ever text', () => {
		vi.stubGlobal('document', { createElement: el });
		const list = el('ul');
		drawRoster(
			list as unknown as HTMLElement,
			[
				{ id: 0, name: 'Rick', colour: '#fff' },
				{ id: 1, name: '<b>x</b>', colour: '#fff' }
			],
			0,
			new Set(),
			() => {}
		);
		expect(list.children).toHaveLength(2);
		expect(text(list.children[1]!)).toContain('<b>x</b>');
		expect(all(list).some((e) => 'innerHTML' in e)).toBe(false);
	});
});
