import { afterEach, describe, expect, it, vi } from 'vitest';
import { SEAT_COLOURS } from '../../core/net/mp/colour';
import { PAPER_WHITE } from '../../core/net/radarMark';
import { createNameTags } from './nameTags';

/** Just enough of an element for the tags: style, children, text. */
interface FakeEl {
	tag: string;
	className: string;
	style: Record<string, string>;
	children: FakeEl[];
	textContent: string;
	hidden: boolean;
	append(...els: FakeEl[]): void;
	setAttribute(): void;
	remove(): void;
}

function el(tag: string): FakeEl {
	return {
		tag,
		className: '',
		style: {},
		children: [],
		textContent: '',
		hidden: false,
		append(...els) {
			this.children.push(...els);
		},
		setAttribute() {},
		remove() {}
	};
}

const all = (e: FakeEl): FakeEl[] => [e, ...e.children.flatMap(all)];
const text = (e: FakeEl): string => e.textContent + e.children.map(text).join('');

afterEach(() => vi.unstubAllGlobals());

describe('name tags carry the dot (#1592)', () => {
	const RED = SEAT_COLOURS[0]!.hex;
	const BLUE = SEAT_COLOURS[1]!.hex;
	const at = { x: 0, y: 0, behind: false };

	function tagsFor(list: { id: number; name: string; colour: string }[]) {
		vi.stubGlobal('document', { createElement: el });
		const parent = el('div');
		const tags = createNameTags(parent as unknown as HTMLElement);
		tags.update(list.map((p) => ({ ...p, at })));
		return { parent, tags };
	}

	it("sets the name in paper white with a dot of the player's colour beside it", () => {
		const { parent } = tagsFor([{ id: 2, name: 'Hikaru', colour: RED }]);
		const [tag] = parent.children;
		expect(tag).toBeDefined();
		expect(tag!.style['color']).toBe(PAPER_WHITE);
		expect(text(tag!)).toBe('Hikaru');
		const dot = all(tag!).find((e) => e.className === 'mp-name-dot');
		expect(dot, 'a dot').toBeDefined();
		expect(dot!.style['background']).toBe(RED);
	});

	it('never sets a red player’s name in red', () => {
		const { parent } = tagsFor([{ id: 2, name: 'Max', colour: RED }]);
		const coloured = all(parent.children[0]!).filter((e) => e.style['color'] === RED);
		expect(coloured).toEqual([]);
		expect(parent.children[0]!.style['color']).toBe(PAPER_WHITE);
	});

	it('follows a seat’s new name and colour', () => {
		const { parent, tags } = tagsFor([{ id: 2, name: 'Max', colour: RED }]);
		tags.update([{ id: 2, name: 'Miriya', colour: BLUE, at }]);
		const tag = parent.children[0]!;
		expect(tag.style['color']).toBe(PAPER_WHITE);
		expect(text(tag)).toBe('Miriya');
		expect(all(tag).find((e) => e.className === 'mp-name-dot')?.style['background']).toBe(BLUE);
	});
});

describe('the chat bubble rides on the name tag (#2239, spec section 7.3)', () => {
	const at = { x: 0, y: 0, behind: false };
	const BLUE = SEAT_COLOURS[1]!.hex;

	function tagsWith(bubble: string | null) {
		vi.stubGlobal('document', { createElement: el });
		const parent = el('div');
		const tags = createNameTags(parent as unknown as HTMLElement);
		tags.update([{ id: 2, name: 'Lisa', colour: BLUE, at, bubble }]);
		return { parent, tags };
	}
	const bubbleOf = (parent: FakeEl) =>
		all(parent.children[0]!).find((e) => e.className === 'mp-bubble');

	it('sets the line above the name, on the HUD layer, only ever as text', () => {
		const { parent } = tagsWith('<b>on my way</b>');
		const bubble = bubbleOf(parent);
		expect(bubble, 'a bubble').toBeDefined();
		expect(bubble!.hidden).toBe(false);
		expect(bubble!.textContent).toBe('<b>on my way</b>');
		expect(bubble!.children).toEqual([]);
		expect('innerHTML' in bubble!).toBe(false);
		// The name is still the name.
		const name = parent.children[0]!.children.find(
			(c) => c.className !== 'mp-bubble' && c.textContent === 'Lisa'
		);
		expect(name).toBeDefined();
	});

	it('hides when the line has run its life, and comes back with the next', () => {
		const { parent, tags } = tagsWith('hi');
		tags.update([{ id: 2, name: 'Lisa', colour: BLUE, at, bubble: null }]);
		expect(bubbleOf(parent)?.hidden).toBe(true);
		tags.update([{ id: 2, name: 'Lisa', colour: BLUE, at, bubble: 'again' }]);
		expect(bubbleOf(parent)?.hidden).toBe(false);
		expect(bubbleOf(parent)?.textContent).toBe('again');
	});
});

describe('the typing marker rides on the name tag (#2240, spec section 7.3)', () => {
	const at = { x: 0, y: 0, behind: false };
	const BLUE = SEAT_COLOURS[1]!.hex;
	const dotsOf = (parent: FakeEl) =>
		all(parent.children[0]!).find((e) => e.className === 'mp-typing');

	function tagsTyping(typing: boolean, bubble: string | null = null) {
		vi.stubGlobal('document', { createElement: el });
		const parent = el('div');
		const tags = createNameTags(parent as unknown as HTMLElement);
		tags.update([{ id: 2, name: 'Lisa', colour: BLUE, at, bubble, typing }]);
		return { parent, tags };
	}

	it('three dots over the head while they type, and no text added to the tag', () => {
		const { parent } = tagsTyping(true);
		const dots = dotsOf(parent);
		expect(dots, 'the marker').toBeDefined();
		expect(dots!.hidden).toBe(false);
		expect(dots!.children.filter((c) => c.className === 'mp-typing-dot')).toHaveLength(3);
		expect(text(parent.children[0]!)).toBe('Lisa');
	});

	it('gone when they stop, back when they start again', () => {
		const { parent, tags } = tagsTyping(true);
		tags.update([{ id: 2, name: 'Lisa', colour: BLUE, at, typing: false }]);
		expect(dotsOf(parent)?.hidden).toBe(true);
		tags.update([{ id: 2, name: 'Lisa', colour: BLUE, at, typing: true }]);
		expect(dotsOf(parent)?.hidden).toBe(false);
	});

	it('hidden for a player not typing, and the bubble shows beside it unchanged', () => {
		const { parent } = tagsTyping(false, 'hi');
		expect(dotsOf(parent)?.hidden).toBe(true);
		const bubble = all(parent.children[0]!).find((e) => e.className === 'mp-bubble');
		expect(bubble?.hidden).toBe(false);
		expect(bubble?.textContent).toBe('hi');
	});
});

describe('a tag by distance (#2241, spec section 7.3)', () => {
	const at = { x: 0, y: 0, behind: false };
	const BLUE = SEAT_COLOURS[1]!.hex;
	const nameOf = (tag: FakeEl) => tag.children.find((c) => c.textContent === 'Lisa');
	const dotOf = (tag: FakeEl) => all(tag).find((e) => e.className === 'mp-name-dot');

	function tagAt(fade: { name: number; scale: number; pip: boolean } | undefined) {
		vi.stubGlobal('document', { createElement: el });
		const parent = el('div');
		const tags = createNameTags(parent as unknown as HTMLElement);
		tags.update([{ id: 2, name: 'Lisa', colour: BLUE, at, ...(fade && { fade }) }]);
		return { tag: parent.children[0]!, tags };
	}

	it('near, the whole name at full size', () => {
		const { tag } = tagAt({ name: 1, scale: 1, pip: false });
		expect(nameOf(tag)?.hidden).toBe(false);
		expect(nameOf(tag)?.style['opacity']).toBe('1');
		expect(tag.hidden).toBe(false);
	});

	it('between, the name dims and the tag shrinks', () => {
		const { tag } = tagAt({ name: 0.5, scale: 0.8, pip: false });
		expect(nameOf(tag)?.hidden).toBe(false);
		expect(nameOf(tag)?.style['opacity']).toBe('0.5');
		expect(tag.style['transform']).toContain('scale(0.8)');
	});

	it('far, only the pip: the name hidden, the dot still there', () => {
		const { tag } = tagAt({ name: 0, scale: 0.6, pip: true });
		expect(tag.hidden).toBe(false);
		expect(nameOf(tag)?.hidden).toBe(true);
		expect(dotOf(tag)?.hidden).toBe(false);
		expect(tag.style['transform']).toContain('scale(0.6)');
	});

	it('and back: closing in brings the name back', () => {
		const { tag, tags } = tagAt({ name: 0, scale: 0.6, pip: true });
		tags.update([
			{ id: 2, name: 'Lisa', colour: BLUE, at, fade: { name: 1, scale: 1, pip: false } }
		]);
		expect(nameOf(tag)?.hidden).toBe(false);
		expect(nameOf(tag)?.style['opacity']).toBe('1');
		expect(tag.style['transform']).not.toContain('scale(0.6)');
	});
});
