import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CALLOUT,
	CALLOUT_HOLD_MS,
	CALLOUT_OUT_MS,
	createHandover,
	DEFAULT_CUE,
	handoverCallout,
	pickCue
} from './handover';

describe('pickCue (#180)', () => {
	it('defaults to the guess shipped on the decision card', () => {
		expect(DEFAULT_CUE).toBe('control');
		expect(pickCue('')).toBe('control');
		expect(pickCue('?cue=')).toBe('control');
		expect(pickCue('?cue=nonsense')).toBe('control');
	});

	it('takes each option by name or by its letter on the card', () => {
		expect(pickCue('?cue=control')).toBe('control');
		expect(pickCue('?cue=a')).toBe('control');
		expect(pickCue('?cue=hud')).toBe('hud');
		expect(pickCue('?cue=B')).toBe('hud');
		expect(pickCue('?cue=%20off%20')).toBe('off');
		expect(pickCue('?cue=c')).toBe('off');
		expect(pickCue('?intro=1&cue=hud')).toBe('hud');
	});
});

describe('handoverCallout (#180)', () => {
	const none = { text: '', leaving: false };

	it('says nothing before the handover', () => {
		for (const phase of ['title', 'deck', 'launch'] as const)
			expect(handoverCallout('control', phase, 0)).toEqual(none);
	});

	it('calls the handover from its first step, held, then steps out', () => {
		expect(handoverCallout('control', 'flight', 0)).toEqual({ text: CALLOUT, leaving: false });
		expect(handoverCallout('control', 'flight', CALLOUT_HOLD_MS - 1)).toEqual({
			text: CALLOUT,
			leaving: false
		});
		expect(handoverCallout('control', 'flight', CALLOUT_HOLD_MS)).toEqual({
			text: CALLOUT,
			leaving: true
		});
		expect(handoverCallout('control', 'flight', CALLOUT_HOLD_MS + CALLOUT_OUT_MS)).toEqual(none);
		expect(handoverCallout('control', 'flight', 60_000)).toEqual(none);
	});

	it('is brief: gone inside the first three seconds of flight', () => {
		expect(CALLOUT_HOLD_MS + CALLOUT_OUT_MS).toBeLessThanOrEqual(3000);
		expect(CALLOUT_HOLD_MS).toBeGreaterThanOrEqual(1000);
	});

	it('only the control cue has words', () => {
		for (const cue of ['hud', 'off'] as const)
			expect(handoverCallout(cue, 'flight', 0)).toEqual(none);
	});

	it('reads as a pilot handover, in the HUD language (uppercased by CSS)', () => {
		expect(CALLOUT).toBe('You have control');
	});
});

/** The callout as far as createHandover writes to it. */
function callout() {
	const classes = new Set<string>();
	const writes: string[] = [];
	let text: string | null = '';
	return {
		writes,
		classes,
		get textContent() {
			return text;
		},
		set textContent(next: string | null) {
			writes.push(String(next));
			text = next;
		},
		classList: {
			toggle(name: string, on: boolean) {
				if (on) classes.add(name);
				else classes.delete(name);
				return on;
			},
			contains: (name: string) => classes.has(name)
		}
	};
}

describe('createHandover (#180)', () => {
	it('marks the cue on the body, so the stylesheet picks the HUD entrance', () => {
		const dataset: Record<string, string> = {};
		createHandover(callout(), dataset, 'hud');
		expect(dataset['cue']).toBe('hud');
	});

	it('writes the callout only when it changes', () => {
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.update('launch', 16);
		handover.update('launch', 16);
		expect(el.writes).toEqual([]);
		handover.update('flight', 16);
		handover.update('flight', 16);
		handover.update('flight', 16);
		expect(el.writes).toEqual([CALLOUT]);
	});

	it('counts from the handover frame on the frame delta, then steps out and clears', () => {
		// Each frame shows the time of the frames before it: the handover's own is 0 ms in.
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.update('launch', 16);
		handover.update('flight', 16); // 0 ms in
		expect(el.textContent).toBe(CALLOUT);
		handover.update('flight', CALLOUT_HOLD_MS - 17); // 16 ms in
		handover.update('flight', 1); // HOLD - 1 ms in
		expect(el.classes.has('leaving')).toBe(false);
		handover.update('flight', CALLOUT_OUT_MS); // HOLD ms in
		expect(el.textContent).toBe(CALLOUT);
		expect(el.classes.has('leaving')).toBe(true);
		handover.update('flight', 16); // HOLD + OUT ms in
		expect(el.textContent).toBe('');
		expect(el.classes.has('leaving')).toBe(false);
	});

	it('holds while the menu pauses the run (a zero frame delta)', () => {
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.update('flight', 0);
		for (let i = 0; i < 1000; i++) handover.update('flight', 0);
		expect(el.textContent).toBe(CALLOUT);
	});

	it('calls it again after an instant replay', () => {
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.update('flight', 5000);
		handover.update('flight', 16);
		handover.update('deck', 16);
		handover.update('launch', 16);
		handover.update('flight', 16);
		expect(el.writes).toEqual([CALLOUT, '', CALLOUT]);
	});
});

describe('the HUD entrance in the stylesheet (#180)', () => {
	const intro = readFileSync(new URL('../intro.css', import.meta.url), 'utf-8');

	it('holds the instruments back through the launch, except with ?cue=off', () => {
		expect(intro).toMatch(
			/body\[data-intro='launch'\]:not\(\[data-cue='off'\]\) #instruments[\s,{]/
		);
	});

	it('brings every instrument in at the handover, on twos', () => {
		for (const hud of ['#sight', '#reticle', '#instruments', '#controls', 'nav', '#fps']) {
			const rule = new RegExp(
				String.raw`body\[data-intro='flight'\]:not\(\[data-cue='off'\]\)[^{]*${hud}[^{]*\{[^}]*animation: ui-power `
			);
			expect(intro, hud).toMatch(rule);
		}
	});

	it('powers up in held steps, never eased (Decisions/0011: on twos)', () => {
		const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf-8');
		for (const name of ['ui-power', 'ui-power-off']) {
			const body = new RegExp(String.raw`@keyframes ${name} \{([\s\S]*?)\n\}`).exec(theme)?.[1];
			expect(body, name).toBeDefined();
			const stops = body!.match(/%\s*\{/g)!.length;
			const stepped = body!.match(/animation-timing-function: steps\(1, end\)/g)?.length ?? 0;
			expect(stepped, name).toBe(stops - 1);
		}
	});

	it('has the callout in index.html as a live status, empty until the handover', () => {
		const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf-8');
		expect(html).toMatch(/<p id="handover" role="status" aria-live="polite"><\/p>/);
	});

	it('removes all of it under reduced motion (the theme kills every animation)', () => {
		const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf-8');
		expect(theme).toMatch(
			/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/
		);
	});
});
