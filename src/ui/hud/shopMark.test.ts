import { describe, expect, it } from 'vitest';
import { createShopMarks, pickShopMarks, shopMarks, type ShopMarkKind } from './shopMark';

function fakeEl() {
	const props = new Map<string, string>();
	return {
		hidden: false,
		className: '',
		style: {
			left: '',
			top: '',
			setProperty: (k: string, v: string) => void props.set(k, v)
		},
		props
	};
}

describe('the disc and the stereo marked while flying (#690)', () => {
	it('marks the disc till it is taken, and the stereo till it plays or falls', () => {
		expect(shopMarks('shelf', { flying: true })).toEqual(['disc', 'stereo']);
		expect(shopMarks('carried', { flying: true })).toEqual(['stereo']);
		expect(shopMarks('playing', { flying: true })).toEqual([]);
		expect(shopMarks('silent', { flying: true })).toEqual([]);
	});

	it('marks nothing on foot (the scope has them), with no run, or once it has ended', () => {
		expect(shopMarks('shelf', { flying: false })).toEqual([]);
		expect(shopMarks(null, { flying: true })).toEqual([]);
		expect(shopMarks('shelf', { flying: true, ended: true })).toEqual([]);
	});

	it('sits over its shop in view, and rides the edge pointing its way out of view', () => {
		const els = new Map<ShopMarkKind, ReturnType<typeof fakeEl>>();
		const marks = createShopMarks(
			(kind) => {
				const el = fakeEl();
				els.set(kind, el);
				return el;
			},
			() => 1
		);
		expect(els.get('disc')!.hidden).toBe(true);
		marks.update([
			{ kind: 'disc', at: { x: 0, y: 0, behind: false } },
			{ kind: 'stereo', at: { x: 3, y: 0, behind: false } }
		]);
		const disc = els.get('disc')!,
			stereo = els.get('stereo')!;
		expect(disc.hidden).toBe(false);
		expect(disc.className).toBe('shop-mark disc box');
		expect(disc.style.left).toBe('50%');
		expect(stereo.className).toBe('shop-mark stereo arrow');
		expect(stereo.props.get('--angle')).toBe('0deg');
		marks.update([{ kind: 'stereo', at: { x: 0, y: 0, behind: false } }]);
		expect(disc.hidden).toBe(true);
		expect(stereo.className).toBe('shop-mark stereo box');
	});

	it('does nothing with the kill switch: no elements', () => {
		const marks = createShopMarks(() => null);
		expect(() => marks.update([{ kind: 'disc', at: { x: 0, y: 0, behind: false } }])).not.toThrow();
	});

	it('ships standard, with ?shopmark=off the kill switch', () => {
		expect(pickShopMarks('')).toBe(true);
		expect(pickShopMarks('?shopmark=off')).toBe(false);
		expect(pickShopMarks('?shopmark=on')).toBe(true);
	});
});
