import { describe, expect, it } from 'vitest';
import { bindDropButton } from './dropButton';

/** A stand-in button: its listeners and `hidden`. */
function fakeButton() {
	const on = new Map<string, (e: Event) => void>();
	return {
		hidden: true,
		addEventListener: (type: string, fn: (e: Event) => void) => on.set(type, fn),
		fire: (type: string) => on.get(type)?.({ preventDefault() {} } as Event)
	};
}

describe('the Drop button (#918)', () => {
	it('drops on a press, and shows only while asked to', () => {
		const button = fakeButton();
		let drops = 0;
		const drop = bindDropButton(button as unknown as HTMLElement, { pressDrop: () => drops++ });
		button.fire('pointerdown');
		expect(drops).toBe(1);
		drop.show(true);
		expect(button.hidden).toBe(false);
		drop.show(false);
		expect(button.hidden).toBe(true);
	});

	it('is a no-op without its element', () => {
		expect(() => bindDropButton(null, { pressDrop() {} }).show(true)).not.toThrow();
	});
});
