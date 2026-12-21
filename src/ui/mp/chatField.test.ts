import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAPER_WHITE } from '../../core/net/radarMark';
import { LOG_DIM_MS, chatKey, drawLog, logDim, padLeaves } from './chatField';

describe('chat keys (#2239, spec section 7.3)', () => {
	it('Enter opens the field in a world, and in single player opens nothing', () => {
		expect(chatKey({ open: false, inWorld: true }, 'Enter')).toBe('open');
		expect(chatKey({ open: false, inWorld: false }, 'Enter')).toBeNull();
		expect(chatKey({ open: false, inWorld: true }, 'KeyW')).toBeNull();
		expect(chatKey({ open: false, inWorld: true }, 'Escape')).toBeNull();
	});

	it('while open, Enter sends, Escape cancels, and every other key is the field’s', () => {
		const open = { open: true, inWorld: true };
		expect(chatKey(open, 'Enter')).toBe('send');
		expect(chatKey(open, 'Escape')).toBe('cancel');
		expect(chatKey(open, 'KeyW')).toBeNull();
		expect(chatKey(open, 'Space')).toBeNull();
	});
});

describe('a pad never gets stuck in the field (#2239)', () => {
	it('any new button press lets the player out', () => {
		expect(padLeaves([false, false, false], [false, true, false])).toBe(true);
		expect(padLeaves(null, [false, false, true])).toBe(true);
	});

	it('a button already held when the field opened does not, until it is pressed again', () => {
		expect(padLeaves([true, false], [true, false])).toBe(false);
		expect(padLeaves([true, false], [false, false])).toBe(false);
		expect(padLeaves([false, false], [true, false])).toBe(true);
		expect(padLeaves([], [])).toBe(false);
	});
});

describe('the log dims when quiet (#2239)', () => {
	it('dims 15 s after the last line, and comes back while the field is open', () => {
		expect(LOG_DIM_MS).toBe(15_000);
		expect(logDim(10_000, 0, false)).toBe(false);
		expect(logDim(15_000, 0, false)).toBe(true);
		expect(logDim(15_000, 0, true)).toBe(false);
		expect(logDim(0, null, false)).toBe(true);
	});
});

/** Just enough of an element for the log. */
interface FakeEl {
	className: string;
	style: Record<string, string>;
	children: FakeEl[];
	textContent: string;
	append(...els: FakeEl[]): void;
	replaceChildren(...els: FakeEl[]): void;
}
function el(): FakeEl {
	return {
		className: '',
		style: {},
		children: [],
		textContent: '',
		append(...els) {
			this.children.push(...els);
		},
		replaceChildren(...els) {
			this.children = [...els];
		}
	};
}
const all = (e: FakeEl): FakeEl[] => [e, ...e.children.flatMap(all)];

afterEach(() => vi.unstubAllGlobals());

describe('the log draws lines only as text (#2239, spec section 7.3)', () => {
	it("one row a line: the sender's colour as a dot, the name in white, the line as text", () => {
		vi.stubGlobal('document', { createElement: el });
		const list = el();
		drawLog(list as unknown as HTMLElement, [
			{ seq: 1, from: 2, name: 'Lisa', colour: '#3a7bff', text: '<i>hi</i>' },
			{ seq: 2, from: 1, name: 'Rick', colour: '#ff3b30', text: 'on my way' }
		]);
		expect(list.children).toHaveLength(2);
		const row = list.children[0]!;
		const parts = all(row);
		expect(parts.find((p) => p.className === 'mp-chat-dot')?.style['background']).toBe('#3a7bff');
		const name = parts.find((p) => p.className === 'mp-chat-name');
		expect(name?.textContent).toBe('Lisa');
		expect(name?.style['color'] ?? PAPER_WHITE).toBe(PAPER_WHITE);
		const text = parts.find((p) => p.className === 'mp-chat-text');
		expect(text?.textContent).toBe('<i>hi</i>');
		expect(parts.some((p) => 'innerHTML' in p)).toBe(false);
		// Drawn again, the rows are the new lines, not added to the old.
		drawLog(list as unknown as HTMLElement, [
			{ seq: 3, from: 1, name: 'Rick', colour: '#ff3b30', text: 'x' }
		]);
		expect(list.children).toHaveLength(1);
	});
});
