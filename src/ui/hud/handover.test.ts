import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CALLOUT,
	CALLOUT_HOLD_MS,
	CALLOUT_OUT_MS,
	CALLOUT_OUT_VAR,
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
		expect(handoverCallout('control', null)).toEqual(none);
	});

	it('calls the handover from its first step, held, then steps out', () => {
		expect(handoverCallout('control', 0)).toEqual({ text: CALLOUT, leaving: false });
		expect(handoverCallout('control', CALLOUT_HOLD_MS - 1)).toEqual({
			text: CALLOUT,
			leaving: false
		});
		expect(handoverCallout('control', CALLOUT_HOLD_MS)).toEqual({ text: CALLOUT, leaving: true });
		expect(handoverCallout('control', CALLOUT_HOLD_MS + CALLOUT_OUT_MS)).toEqual(none);
		expect(handoverCallout('control', 60_000)).toEqual(none);
	});

	it('is brief: gone inside the first three seconds of flight', () => {
		expect(CALLOUT_HOLD_MS + CALLOUT_OUT_MS).toBeLessThanOrEqual(3000);
		expect(CALLOUT_HOLD_MS).toBeGreaterThanOrEqual(1000);
	});

	it('only the control cue has words', () => {
		for (const cue of ['hud', 'off'] as const) expect(handoverCallout(cue, 0)).toEqual(none);
	});
});

/** The callout as far as createHandover writes to it. */
function callout() {
	const classes = new Set<string>();
	const writes: string[] = [];
	const props: Record<string, string> = {};
	let text: string | null = '';
	return {
		writes,
		classes,
		props,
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
			}
		},
		style: {
			setProperty(name: string, value: string) {
				props[name] = value;
			}
		}
	};
}

describe('createHandover (#180)', () => {
	it('marks the cue on the body, so the stylesheet picks the HUD entrance', () => {
		const dataset: Record<string, string> = {};
		createHandover(callout(), dataset, 'hud');
		expect(dataset['cue']).toBe('hud');
	});

	it("gives the stylesheet the step out's length, so CSS and the timer cannot drift", () => {
		const el = callout();
		createHandover(el, {}, 'control');
		expect(el.props[CALLOUT_OUT_VAR]).toBe(`${CALLOUT_OUT_MS}ms`);
	});

	it('stays quiet until control is handed over, then writes only on a change', () => {
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.frame(16);
		handover.frame(16);
		expect(el.writes).toEqual([]);
		handover.handedOver();
		handover.frame(16);
		handover.frame(16);
		handover.frame(16);
		expect(el.writes).toEqual([CALLOUT]);
	});

	it('counts from the handover on the frame delta, then steps out and clears', () => {
		// Each frame shows the time of the frames before it: the handover's own is 0 ms in.
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.handedOver();
		handover.frame(16); // 0 ms in
		expect(el.textContent).toBe(CALLOUT);
		handover.frame(CALLOUT_HOLD_MS - 17); // 16 ms in
		handover.frame(1); // HOLD - 1 ms in
		expect(el.classes.has('leaving')).toBe(false);
		handover.frame(CALLOUT_OUT_MS); // HOLD ms in
		expect(el.textContent).toBe(CALLOUT);
		expect(el.classes.has('leaving')).toBe(true);
		handover.frame(16); // HOLD + OUT ms in
		expect(el.textContent).toBe('');
		expect(el.classes.has('leaving')).toBe(false);
	});

	it('holds while the menu pauses the run (a zero frame delta)', () => {
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.handedOver();
		for (let i = 0; i < 1000; i++) handover.frame(0);
		expect(el.textContent).toBe(CALLOUT);
	});

	it('a restart mid-callout clears it, and the next handover calls it again from the start', () => {
		const el = callout();
		const handover = createHandover(el, {}, 'control');
		handover.handedOver();
		handover.frame(CALLOUT_HOLD_MS); // leaving
		handover.frame(16);
		expect(el.classes.has('leaving')).toBe(true);
		handover.reset();
		handover.frame(16);
		expect(el.textContent).toBe('');
		expect(el.classes.has('leaving')).toBe(false);
		handover.handedOver();
		handover.frame(16);
		expect(el.textContent).toBe(CALLOUT);
		expect(el.classes.has('leaving')).toBe(false);
	});
});

describe('main.ts wiring (#180)', () => {
	const main = readFileSync(new URL('../../main.ts', import.meta.url), 'utf-8');

	it("fires from the run's one handover predicate, beside tilt's recentre (#182)", () => {
		expect(main).toMatch(
			/if \(controlHandedOver\(run, step\.run\)\) \{[^}]*input\.recentre\(\);[^}]*handover\.handedOver\(\);[^}]*\}/
		);
	});

	it('clears the callout on every restart', () => {
		expect(main).toMatch(/function reset\(\) \{[^}]*handover\.reset\(\);/);
	});
});

describe('the HUD entrance in the stylesheet (#180)', () => {
	const intro = readFileSync(new URL('../intro.css', import.meta.url), 'utf-8');
	const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf-8');
	const keyframes = (name: string) =>
		new RegExp(String.raw`@keyframes ${name} \{([\s\S]*?)\n\}`).exec(theme)?.[1];

	it('holds the instruments back through the launch, except with ?cue=off', () => {
		expect(intro).toMatch(
			/body\[data-intro='launch'\]:not\(\[data-cue='off'\]\) #instruments[\s,{]/
		);
	});

	it('brings every instrument in at the handover with the power-up', () => {
		for (const hud of ['#sight', '#reticle', '#instruments', '#controls', 'nav', '#fps']) {
			const rule = new RegExp(
				String.raw`body\[data-intro='flight'\]:not\(\[data-cue='off'\]\)[^{]*${hud}[^{]*\{[^}]*animation: ui-power `
			);
			expect(intro, hud).toMatch(rule);
		}
	});

	it('keeps a waiting control out of reach: hidden, not just transparent, before it powers up', () => {
		// Fill-mode both holds the first keyframe through the delay, so Restart
		// and Menu cannot be clicked or tabbed to while they are still invisible.
		const first = /0% \{([^}]*)\}/.exec(keyframes('ui-power')!)![1]!;
		expect(first).toContain('opacity: 0');
		expect(first).toContain('visibility: hidden');
		expect(intro).toMatch(/:is\(nav, #fps\) \{\s*animation: ui-power 360ms \d+ms both;/);
	});

	it('powers up in held steps, never eased (Decisions/0011: on twos)', () => {
		for (const name of ['ui-power', 'ui-power-off']) {
			const body = keyframes(name);
			expect(body, name).toBeDefined();
			const stops = body!.match(/%\s*\{/g)!.length;
			const stepped = body!.match(/animation-timing-function: steps\(1, end\)/g)?.length ?? 0;
			expect(stepped, name).toBe(stops - 1);
		}
	});

	it("steps the callout out over the timer's length, not a copy of it", () => {
		expect(theme).toMatch(
			new RegExp(
				String.raw`#handover\.leaving \{\s*animation: ui-power-off var\(${CALLOUT_OUT_VAR}\) both;`
			)
		);
	});

	it('has the callout in index.html as a live status, empty until the handover', () => {
		const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf-8');
		expect(html).toMatch(/<p id="handover" role="status" aria-live="polite"><\/p>/);
	});
});
