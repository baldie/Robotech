import { afterEach, describe, expect, it, vi } from 'vitest';
import { SEAT_COLOURS } from '../../core/net/mp/colour';
import { PAPER_WHITE } from '../../core/net/mp/radarMark';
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
