import { expect, it } from 'vitest';
import { bindRepairRing } from './repairRing';

it('shows the fill while the hold can repair, and hides otherwise (#446)', () => {
	const offsets: string[] = [];
	const attrs = new Map<string, boolean>([['hidden', true]]);
	const arc = { style: { setProperty: (_: string, v: string) => offsets.push(v) } };
	const ring = {
		querySelector: () => arc,
		toggleAttribute: (name: string, on: boolean) => attrs.set(name, on)
	} as unknown as SVGElement;
	const r = bindRepairRing(ring);
	r.show(0);
	expect(attrs.get('hidden')).toBe(false);
	expect(offsets.at(-1)).toBe('100');
	r.show(0.5);
	expect(offsets.at(-1)).toBe('50');
	r.show(1.4);
	expect(offsets.at(-1)).toBe('0');
	r.show(null);
	expect(attrs.get('hidden')).toBe(true);
	// No element: nothing to do, and nothing breaks.
	bindRepairRing(null).show(0.3);
});
