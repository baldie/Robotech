// The phone's Accelerate button (#3294): held, it drives.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bindGasButton } from './gasButton';

function setup() {
	const button = Object.assign(new EventTarget(), { hidden: true }) as unknown as HTMLElement;
	const calls: boolean[] = [];
	const gas = bindGasButton(button, { pressGas: (down) => calls.push(down) });
	const emit = (type: string) => {
		const event = new Event(type, { cancelable: true });
		button.dispatchEvent(event);
		return event;
	};
	return { calls, emit, gas, button };
}

describe('the Accelerate button (#3294)', () => {
	it('drives from the press to the release, never the finger drifting off it', () => {
		for (const release of ['pointerup', 'pointercancel', 'lostpointercapture']) {
			const { calls, emit } = setup();
			expect(emit('pointerdown').defaultPrevented).toBe(true);
			emit('pointerleave');
			expect(calls).toEqual([true]);
			emit(release);
			expect(calls).toEqual([true, false]);
		}
	});

	it('takes no focus and brings up no callout', () => {
		const { emit } = setup();
		for (const type of ['touchstart', 'mousedown', 'contextmenu', 'selectstart', 'dragstart'])
			expect(emit(type).defaultPrevented, type).toBe(true);
	});

	it('lets go as it hides, and only shows and hides on a change', () => {
		const { calls, emit, gas, button } = setup();
		gas.show(true);
		expect(button.hidden).toBe(false);
		emit('pointerdown');
		gas.show(false);
		expect(button.hidden).toBe(true);
		expect(calls).toEqual([true, false]);
		gas.show(false);
		expect(calls).toEqual([true, false]);
	});

	it('is on the page, in the thumb column, dressed as its other buttons are', () => {
		const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
		expect(read('../../../index.html')).toMatch(/<button id="gas"[^>]*hidden>Accelerate<\/button>/);
		const lists = (css: string) =>
			[...css.matchAll(/:is\(([^)]*#crouch[^)]*)\)/g)].map((m) => m[1]!);
		for (const css of [read('../../style.css'), read('../theme.css')]) {
			expect(lists(css).length).toBeGreaterThan(2);
			for (const list of lists(css)) expect(list).toContain('#gas');
		}
	});
});
