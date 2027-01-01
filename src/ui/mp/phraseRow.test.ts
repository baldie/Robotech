/**
 * Quick phrases on the page (#2240, spec section 7.3): the row of six over the
 * open field (labelled, Tab-reachable buttons, a tap sends), and on a keyboard
 * the number keys 1 to 6 on an empty field.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHRASES } from '../../core/net/mp/phrases';
import { drawPhrases, phraseKey } from './chatField';

describe('number keys send a phrase on an empty field (#2240)', () => {
	it('1 to 6 on an empty field are the six phrases, in order', () => {
		for (let i = 0; i < 6; i++) expect(phraseKey('', String(i + 1))).toBe(i);
	});

	it('once a character is typed, a digit is just text', () => {
		expect(phraseKey('', '2')).toBe(1);
		expect(phraseKey('2', '2')).toBeNull();
		expect(phraseKey('2 more coming', '3')).toBeNull();
		expect(phraseKey(' ', '1')).toBeNull();
	});

	it('other keys and digits past six send nothing', () => {
		expect(phraseKey('', '6')).toBe(5);
		for (const key of ['0', '7', '9', 'a', 'Enter', 'Digit1', 'F1'])
			expect(phraseKey('', key)).toBeNull();
	});
});

describe('the lobby offers its own six (#4494)', () => {
	it('1 to 6 on an empty field send the lobby’s there, and the game’s in the game', () => {
		const ids = ['1', '6', '7'].map((key) => phraseKey('', key, 'lobby'));
		expect(ids).toEqual([6, 11, null]);
		expect(['1', '6', '7'].map((key) => phraseKey('', key, 'game'))).toEqual([0, 5, null]);
		expect(phraseKey('2', '1', 'lobby')).toBeNull();
	});
});

/** Just enough of an element for the row. */
interface FakeEl {
	tag: string;
	className: string;
	type: string;
	tabIndex: number;
	textContent: string;
	attrs: Record<string, string>;
	children: FakeEl[];
	listeners: Record<string, (() => void)[]>;
	setAttribute(name: string, value: string): void;
	addEventListener(type: string, fn: () => void): void;
	append(...els: FakeEl[]): void;
	replaceChildren(...els: FakeEl[]): void;
}
function el(tag: string): FakeEl {
	return {
		tag,
		className: '',
		type: '',
		tabIndex: 0,
		textContent: '',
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
		}
	};
}
const all = (e: FakeEl): FakeEl[] => [e, ...e.children.flatMap(all)];
const text = (e: FakeEl): string => e.textContent + e.children.map(text).join('');
/** The accessible name: an aria-label, else the text not hidden from it. */
const named = (e: FakeEl): string =>
	e.attrs['aria-label'] ??
	(e.attrs['aria-hidden'] === 'true' ? '' : e.textContent + e.children.map(named).join(''));

afterEach(() => vi.unstubAllGlobals());

describe('the phrase row (#2240)', () => {
	function row(keys: boolean) {
		vi.stubGlobal('document', { createElement: el });
		const parent = el('div');
		const picked: number[] = [];
		drawPhrases(parent as unknown as HTMLElement, (id) => picked.push(id), keys);
		const buttons = all(parent).filter((e) => e.tag === 'button');
		return { parent, buttons, picked };
	}

	it('six buttons in order, each a plain button labelled with its words', () => {
		const { buttons } = row(false);
		expect(buttons).toHaveLength(6);
		expect(buttons.map(named)).toEqual([...PHRASES]);
		expect(buttons.map((b) => text(b))).toEqual([...PHRASES]);
		for (const b of buttons) {
			expect(b.type).toBe('button');
			// Tab-reachable: nothing takes them out of the order.
			expect(b.tabIndex).toBeGreaterThanOrEqual(0);
		}
	});

	it('a tap sends that phrase', () => {
		const { buttons, picked } = row(false);
		expect(buttons).toHaveLength(6);
		buttons[3]!.listeners['click']!.forEach((fn) => fn());
		buttons[0]!.listeners['click']!.forEach((fn) => fn());
		expect(picked).toEqual([3, 0]);
	});

	it('on a keyboard each shows its number key, kept out of its label', () => {
		const { buttons } = row(true);
		expect(buttons).toHaveLength(6);
		expect(buttons.map(named)).toEqual([...PHRASES]);
		// Its name is part of what shows (no label that differs from the text, axe's rule).
		buttons.forEach((b) => expect(b.attrs['aria-label']).toBeUndefined());
		buttons.forEach((b, i) => {
			const key = all(b).find((e) => e.className === 'mp-phrase-key');
			expect(key?.textContent).toBe(String(i + 1));
			expect(key?.attrs['aria-hidden']).toBe('true');
		});
	});

	it('drawn again, the row is six buttons, not twelve', () => {
		vi.stubGlobal('document', { createElement: el });
		const parent = el('div');
		drawPhrases(parent as unknown as HTMLElement, () => {}, false);
		drawPhrases(parent as unknown as HTMLElement, () => {}, true);
		expect(all(parent).filter((e) => e.tag === 'button')).toHaveLength(6);
	});
});
