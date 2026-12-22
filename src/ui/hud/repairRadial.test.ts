import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createRepair, holdRepair, repairFill } from '../../core/depot/repair';
import { HOLDS } from '../../core/hold/hold';
import { KEYS, PAD } from '../../core/input/bindings';
import {
	bindRepairRadial,
	pickRepairHud,
	radialOffset,
	repairKey,
	type RadialElement
} from './repairRadial';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

/** A stand-in element: its hidden flag, classes, the arc's offset and the letter. */
function fake() {
	const attrs = new Map<string, boolean>([['hidden', true]]);
	const classes = new Set<string>();
	const offsets: string[] = [];
	const arc = { style: { setProperty: (_: string, v: string) => offsets.push(v) } };
	const letter = { textContent: '' as string | null };
	const el: RadialElement = {
		toggleAttribute: (name, on) => void attrs.set(name, on),
		classList: { toggle: (name, on) => void (on ? classes.add(name) : classes.delete(name)) },
		querySelector: (s) => (s === '.fill' ? arc : s === '.key' ? letter : null)
	};
	return { el, attrs, classes, offsets, letter };
}

describe('the repair radial (#754)', () => {
	it("goes round the Use key's own letter: F (#920), the pad's B, a plain ring on touch", () => {
		expect(repairKey('mouse')).toBe(KEYS.exit[0].replace('Key', ''));
		expect(repairKey('mouse')).toBe('F');
		expect(repairKey('gamepad')).toBe('B');
		expect(PAD.exit[0]).toBe(1);
		expect(repairKey('touch')).toBeNull();
	});

	it('fills clockwise as the key is held, and stops where it is when let go', () => {
		const f = fake();
		const radial = bindRepairRadial(f.el);
		const step = 1000 / 60;
		let r = createRepair();
		r = { ...r, toolkit: true };
		const show = (held: boolean) =>
			radial.show({ fill: repairFill(r), held, key: repairKey('mouse') });
		// Offered, before the first press: up, empty, the letter in it.
		show(false);
		expect(f.attrs.get('hidden')).toBe(false);
		expect(f.offsets.at(-1)).toBe('100');
		expect(f.letter.textContent).toBe('F');
		expect(f.classes.has('held')).toBe(false);
		// Held for 2 s of the 5 s hold: two fifths round.
		for (let t = 0; t < 2000; t += step) {
			r = holdRepair(r, 'repair', true, step).repair;
			show(true);
		}
		expect(Number(f.offsets.at(-1))).toBeCloseTo(60, -1);
		expect(f.classes.has('held')).toBe(true);
		const paused = f.offsets.at(-1);
		// Let go for 3 s: it holds where it was, and the letter is let go.
		for (let t = 0; t < 3000; t += step) {
			r = holdRepair(r, 'repair', false, step).repair;
			show(false);
		}
		expect(f.offsets.at(-1)).toBe(paused);
		expect(f.classes.has('held')).toBe(false);
		// Held again: it carries on from there to full, and the hold is done.
		let done = false;
		for (let t = 0; t < HOLDS.repair && !done; t += step) {
			const next = holdRepair(r, 'repair', true, step);
			done = next.done;
			r = next.repair;
			show(true);
		}
		expect(done).toBe(true);
		expect(Number(f.offsets.at(-2))).toBeLessThanOrEqual(1);
		// No longer on offer (the kit is spent): hidden.
		radial.show(null);
		expect(f.attrs.get('hidden')).toBe(true);
	});

	it('maps the fill to the dash offset, clamped, in whole percents', () => {
		expect(radialOffset(0)).toBe(100);
		expect(radialOffset(0.25)).toBe(75);
		expect(radialOffset(0.333)).toBe(67);
		expect(radialOffset(1)).toBe(0);
		expect(radialOffset(1.4)).toBe(0);
		expect(radialOffset(-1)).toBe(100);
	});

	it('is a plain ring with no letter on touch', () => {
		const f = fake();
		bindRepairRadial(f.el).show({ fill: 0.5, held: true, key: null });
		expect(f.classes.has('plain')).toBe(true);
		expect(f.letter.textContent).toBe('');
		// No element: nothing to do, and nothing breaks.
		bindRepairRadial(null).show({ fill: 0.3, held: false, key: 'G' });
	});

	it('`?repairhud=old` is the kill switch back to the old ring', () => {
		expect(pickRepairHud('')).toBe('radial');
		expect(pickRepairHud('?repairhud=old')).toBe('old');
		expect(pickRepairHud('?repairhud=OLD')).toBe('old');
		expect(pickRepairHud('?repairhud=x')).toBe('radial');
	});
});

/**
 * The root cause David hit (#754): #446's ring was in the page, but its rules
 * were lost in #548's merge, so it was laid out in the page's flow, below the
 * screen, and its circles had no stroke: never seen, on any device. Both the
 * radial and the old ring must be placed over the scene, in the centre.
 */
describe('the repair HUD is drawn (#754 root cause)', () => {
	const style = read('../../style.css');
	const theme = read('../theme.css');
	const html = read('../../../index.html');
	const rule = (css: string, selector: string) => {
		const at = css.indexOf(`\n${selector} {`);
		expect(at, `${selector} has rules`).toBeGreaterThanOrEqual(0);
		return css.slice(at, css.indexOf('}', at));
	};

	for (const id of ['#repair-radial', '#repair-ring']) {
		it(`${id} sits fixed in the centre of the screen`, () => {
			const r = rule(style, id);
			expect(r).toMatch(/position: fixed;/);
			expect(r).toMatch(/left: 50%;/);
			expect(r).toMatch(/top: 50%;/);
			expect(r).toMatch(/translate\(-50%, -50%\)/);
			expect(r).toMatch(/pointer-events: none;/);
			expect(rule(style, `${id}[hidden]`)).toMatch(/display: none;/);
		});
	}

	it("the radial's ring is stroked, filling from twelve o'clock clockwise", () => {
		expect(rule(theme, '#repair-radial .fill')).toMatch(/stroke: var\(--ui-phos\);/);
		expect(rule(theme, '#repair-radial .fill')).toMatch(/stroke-dasharray: 100;/);
		expect(rule(theme, '#repair-radial circle')).toMatch(/fill: none;/);
		expect(rule(style, '#repair-radial svg')).toMatch(/rotate\(-90deg\)/);
		expect(rule(style, '#repair-ring circle')).toMatch(/stroke-width: 9;/);
	});

	it('the page has the radial, its arc measured in percent, and the letter', () => {
		expect(html).toMatch(/<div id="repair-radial"[^>]*hidden>/);
		expect(html).toMatch(/<circle class="fill"[^>]*r="42" pathLength="100" \/>/);
		expect(html).toMatch(/<span class="key"/);
	});
});
