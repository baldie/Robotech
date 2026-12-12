import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createLetterbox } from './letterbox';

/** A body's dataset that counts its writes. */
function body() {
	const writes: string[] = [];
	const values: Record<string, string | undefined> = {};
	const dataset = new Proxy(values, {
		set(target, key: string, value: string) {
			writes.push(`${key}=${value}`);
			target[key] = value;
			return true;
		},
		deleteProperty(target, key: string) {
			writes.push(`-${key}`);
			delete target[key];
			return true;
		}
	});
	return { dataset, writes, values };
}

describe('the cutscene letterbox (#834, David picked C on #849)', () => {
	it('marks the body while a scene runs, and clears it when control returns', () => {
		const b = body();
		const box = createLetterbox(b);
		expect(b.values['scene']).toBeUndefined();
		box.frame(true);
		expect(b.values['scene']).toBe('raid');
		box.frame(false);
		expect(b.values['scene']).toBeUndefined();
	});

	it('touches the DOM only on a change, not every frame', () => {
		const b = body();
		const box = createLetterbox(b);
		for (let i = 0; i < 5; i++) box.frame(false);
		for (let i = 0; i < 5; i++) box.frame(true);
		for (let i = 0; i < 5; i++) box.frame(false);
		expect(b.writes).toEqual(['scene=raid', '-scene']);
	});
});

describe('the letterbox in the page and the stylesheet', () => {
	const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf-8');
	const css = readFileSync(new URL('../../style.css', import.meta.url), 'utf-8');

	it('has its bars in the page, out of the accessibility tree', () => {
		expect(html).toMatch(/<div id="letterbox" aria-hidden="true"><\/div>/);
	});

	it('slides the bars in with a transform only, so a phone does no layout', () => {
		expect(css).toMatch(/#letterbox::before,\s*#letterbox::after \{[^}]*transition: transform /);
		expect(css).toMatch(
			/body\[data-scene='raid'\] #letterbox::before,\s*body\[data-scene='raid'\] #letterbox::after \{[^}]*transform: none/
		);
	});

	it('hides the HUD during the scene, but never the scene, its bars, its effects or the pause menu', () => {
		const rule = /body\[data-scene='raid'\]\s*> :not\(([^)]*)\) \{\s*visibility: hidden;/.exec(css);
		expect(rule).not.toBeNull();
		for (const kept of [
			'#scene',
			'#letterbox',
			'#settings',
			'#lift-fade',
			'#cut',
			'#door-flash',
			'#impact-frame',
			'script'
		])
			expect(rule![1], kept).toContain(kept);
	});
});
