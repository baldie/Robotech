import { describe, expect, it } from 'vitest';
import type { BeaconPhase } from '../../core/beacon/beacon';
import { ALWAYS_SHOWN, ALWAYS_SHOWN_KINDS, type RadarKind } from '../../core/onfoot/loot';
import {
	createShopMarks,
	FLIGHT_MARK,
	pickShopMarks,
	shopMarks,
	type ShopMarkKind
} from './shopMark';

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
	it('marks the disc till it is taken, and the stereo only while the disc is carried (#2312)', () => {
		expect(shopMarks('shelf', { flying: true })).toEqual(['disc']);
		expect(shopMarks('carried', { flying: true })).toEqual(['stereo']);
		// Put down: the radar leads back to the disc (its loot mark, #1247), not to an empty boombox.
		expect(shopMarks('dropped', { flying: true })).toEqual([]);
		expect(shopMarks('playing', { flying: true })).toEqual([]);
		expect(shopMarks('silent', { flying: true })).toEqual([]);
	});

	it("with `always` (#690's rule, Experimental), marks the stereo from the start till it plays or falls", () => {
		const always = { flying: true, boomboxes: 'always' } as const;
		expect(shopMarks('shelf', always)).toEqual(['disc', 'stereo']);
		expect(shopMarks('carried', always)).toEqual(['stereo']);
		expect(shopMarks('dropped', always)).toEqual(['stereo']);
		expect(shopMarks('playing', always)).toEqual([]);
		expect(shopMarks('silent', always)).toEqual([]);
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

describe('every kind the radar always shows, marked from the cockpit (#998)', () => {
	const FORMS = ['fighter', 'guardian', 'battloid'] as const;

	it('gives each a mark from the cockpit, or says why not (the spare is sought only on foot)', () => {
		for (const kind of ALWAYS_SHOWN_KINDS)
			expect(Object.prototype.hasOwnProperty.call(FLIGHT_MARK, kind), kind).toBe(true);
		expect(FLIGHT_MARK.spare).toBeNull();
		for (const kind of Object.keys(FLIGHT_MARK) as RadarKind[])
			expect(ALWAYS_SHOWN[kind], kind).toBe(true);
	});

	it('marks each in every form, far off and out of view on the screen edge pointing its way', () => {
		const marked = ALWAYS_SHOWN_KINDS.flatMap((k) => FLIGHT_MARK[k] ?? []);
		expect([...marked].sort()).toEqual(['beacon', 'disc', 'stereo']);
		for (const form of FORMS) {
			// In the Veritech, whatever its form, the pilot is not on foot: flying.
			const shown = shopMarks('shelf', { flying: true, beacon: 'shelf', boomboxes: 'always' });
			expect(shown, form).toEqual(expect.arrayContaining(marked));
			const els = new Map<ShopMarkKind, ReturnType<typeof fakeEl>>();
			const marks = createShopMarks(
				(kind) => {
					const el = fakeEl();
					els.set(kind, el);
					return el;
				},
				() => 16 / 9
			);
			// Far off and behind the camera: never in view.
			marks.update(shown.map((kind) => ({ kind, at: { x: 0.2, y: 0.1, behind: true } })));
			for (const kind of marked) {
				const el = els.get(kind)!;
				expect(el.hidden, `${form} ${kind}`).toBe(false);
				expect(el.className, `${form} ${kind}`).toBe(`shop-mark ${kind} arrow`);
			}
		}
	});

	it('marks the beacon on its shelf, dropped and planted, never carried or spent, never on foot', () => {
		const beacon = (phase: BeaconPhase, flying = true) =>
			shopMarks(null, { flying, beacon: phase }).includes('beacon');
		expect(beacon('shelf')).toBe(true);
		expect(beacon('dropped')).toBe(true);
		expect(beacon('planted')).toBe(true);
		expect(beacon('carried')).toBe(false);
		expect(beacon('spent')).toBe(false);
		expect(beacon('planted', false)).toBe(false);
		expect(shopMarks(null, { flying: true, ended: true, beacon: 'planted' })).toEqual([]);
	});
});
