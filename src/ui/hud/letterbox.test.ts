import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createLetterbox, keepsControl } from './letterbox';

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
		const list = (re: RegExp) =>
			(re.exec(css)?.[1] ?? '')
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean);
		// One rule over body's children, one over <main>'s (#1468): `npm run a11y`
		// checks the result in the real cascade, this keeps the two lists alike.
		const body = list(/body\[data-scene='raid'\]\s*> :not\(([^)]*)\),/);
		const main = list(
			/body\[data-scene='raid'\]\s*main\s*> :not\(([^)]*)\) \{\s*visibility: hidden;/
		);
		expect(body, 'body rule').toContain('main');
		expect(main.length, 'main rule').toBeGreaterThan(0);
		expect(body.filter((s) => s !== 'main')).toEqual(main);
		for (const kept of [
			'#scene',
			'#letterbox',
			'#settings',
			'#cut',
			'#door-flash',
			'#impact-frame',
			'script'
		])
			expect(main, kept).toContain(kept);
	});
});

describe('a shot that leaves the player in control (#4408)', () => {
	it('keeps the bars and the hidden HUD off, so the thumb buttons stay', () => {
		const regis = { eye: 1 };
		const raid = { eye: 2 };
		expect(keepsControl(regis, regis)).toBe(true);
		expect(keepsControl(raid, regis)).toBe(false);
		expect(keepsControl(null, null)).toBe(false);
		expect(keepsControl(raid, null)).toBe(false);
		const b = body();
		const box = createLetterbox(b);
		box.frame(!keepsControl(regis, regis));
		expect(b.values['scene']).toBeUndefined();
		box.frame(!keepsControl(raid, regis));
		expect(b.values['scene']).toBe('raid');
	});

	it('is what main.ts asks of the letterbox each frame, so the Regis shot never sets the scene', () => {
		const main = readFileSync(new URL('../../main.ts', import.meta.url), 'utf-8');
		expect(main).toMatch(/letterbox\.frame\(cutPlaying && !keepsControl\(cutEye, regisEye\)\)/);
		expect(main).not.toMatch(/letterbox\.frame\(cutPlaying\);/);
	});
});
