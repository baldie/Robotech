import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createTankWords } from './tankWords';

interface Fake {
	id: string;
	hidden: boolean;
	textContent: string;
	writes: number;
	attrs: Record<string, string>;
	children: Fake[];
	setAttribute(name: string, value: string): void;
	append(...kids: Fake[]): void;
}
function el(): Fake {
	let text = '';
	return {
		id: '',
		hidden: false,
		writes: 0,
		attrs: {},
		children: [],
		get textContent() {
			return text;
		},
		set textContent(value: string) {
			text = value;
			this.writes++;
		},
		setAttribute(name, value) {
			this.attrs[name] = value;
		},
		append(...kids) {
			this.children.push(...kids);
		}
	};
}

it('shows the words while there are any, says them once to a screen reader, and clears (#4095)', () => {
	const root = el();
	const hud = createTankWords(
		{ createElement: el } as unknown as Document,
		root as unknown as HTMLElement
	);
	expect(root.children).toHaveLength(2);
	const [panel, said] = root.children as [Fake, Fake];
	expect(panel).toMatchObject({ id: 'tank-words', hidden: true });
	expect(said.attrs['role']).toBe('status');
	for (let t = 0; t < 3; t++) hud.update('Protoculture fuel empty');
	expect([panel.hidden, panel.textContent, said.textContent]).toEqual([
		false,
		'Protoculture fuel empty',
		'Protoculture fuel empty'
	]);
	expect(said.writes).toBe(1);
	hud.update(null);
	expect([panel.hidden, said.textContent]).toEqual([true, '']);
});

it('is drawn as written, not in capitals, and goes with the rest on the MIA screen', () => {
	const css = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
	const look = /#tank-words \{[^}]*\}/.exec(css('../theme.css'))?.[0];
	expect(look).toBeDefined();
	expect(look).not.toMatch(/text-transform/);
	expect(css('../../style.css')).toContain('body.mia-screen #tank-words');
});
