import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createLookPrompt, LOOK_PROMPT_TEXT } from './lookPrompt';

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

it('shows "Click to look" while unlocked, speaks once to a screen reader, and hides cleanly (#4585)', () => {
	const root = el();
	const hud = createLookPrompt(
		{ createElement: el } as unknown as Document,
		root as unknown as HTMLElement
	);
	expect(root.children).toHaveLength(2);
	const [panel, said] = root.children as [Fake, Fake];
	expect(panel).toMatchObject({ id: 'look-prompt', hidden: true, textContent: LOOK_PROMPT_TEXT });
	expect(said.attrs['role']).toBe('status');
	for (let t = 0; t < 3; t++) hud.update(true);
	expect([panel.hidden, panel.textContent, said.textContent]).toEqual([
		false,
		'Click to look',
		'Click to look'
	]);
	expect(said.writes).toBe(1);
	hud.update(false);
	expect([panel.hidden, said.textContent]).toEqual([true, '']);
});

it('never blocks clicks, keeps its casing, and hides under MIA, Victory and ended screens', () => {
	const css = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
	const style = css('../../style.css');
	const theme = css('../theme.css');
	const layout = /#look-prompt \{[^}]*\}/.exec(style)?.[0];
	const look = /#look-prompt \{[^}]*\}/.exec(theme)?.[0];
	expect(layout).toContain('pointer-events: none;');
	expect(look).toBeDefined();
	expect(look).not.toMatch(/text-transform/);
	expect(style).toContain('body.mia-screen #look-prompt');
	expect(style).toContain('body.victory #look-prompt');
	expect(style).toContain('body.ended #look-prompt');
});
