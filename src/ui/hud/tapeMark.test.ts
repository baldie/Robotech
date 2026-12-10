import { describe, expect, it } from 'vitest';
import { createTapeMark, pickTapeHud, tapeForced, tapeShown } from './tapeMark';

describe('pickTapeHud (#548)', () => {
	it('is the phosphor row as standard', () => {
		expect(pickTapeHud('')).toBe('row');
		expect(pickTapeHud('?cassette=on')).toBe('row');
		expect(pickTapeHud('?tapehud=nonsense')).toBe('row');
	});
	it('draws the cassette shell for the card’s B', () => {
		expect(pickTapeHud('?tapehud=shell')).toBe('shell');
		expect(pickTapeHud('?tapehud= SHELL ')).toBe('shell');
	});
	it('?tapehud=off is the kill switch', () => {
		expect(pickTapeHud('?tapehud=off')).toBeNull();
		expect(pickTapeHud('?tapehud= Off')).toBeNull();
	});
});

describe('tapeForced', () => {
	it('is only for a capture: ?tapeshow=1', () => {
		expect(tapeForced('')).toBe(false);
		expect(tapeForced('?tapeshow=0')).toBe(false);
		expect(tapeForced('?tapeshow=1')).toBe(true);
	});
});

describe('tapeShown', () => {
	it('shows while the pilot carries the tape, in the machine or on foot alike', () => {
		expect(tapeShown('carried')).toBe(true);
	});
	it('not before it is taken, nor once it is in the stereo or the stereo is gone', () => {
		expect(tapeShown('shelf')).toBe(false);
		expect(tapeShown('playing')).toBe(false);
		expect(tapeShown('silent')).toBe(false);
	});
	it('not without a cassette, nor once the run is over', () => {
		expect(tapeShown(null)).toBe(false);
		expect(tapeShown(undefined)).toBe(false);
		expect(tapeShown('carried', { ended: true })).toBe(false);
	});
	it('always for a capture, unless the run is over', () => {
		expect(tapeShown(null, { forced: true })).toBe(true);
		expect(tapeShown('shelf', { forced: true })).toBe(true);
		expect(tapeShown('carried', { forced: true, ended: true })).toBe(false);
	});
});

function fakeEl() {
	let writes = 0;
	let hidden = false;
	return {
		dataset: {} as Record<string, string | undefined>,
		get hidden() {
			return hidden;
		},
		set hidden(v: boolean) {
			writes++;
			hidden = v;
		},
		writes: () => writes
	};
}

describe('createTapeMark', () => {
	it('starts hidden, marks its look, and shows and hides with the tape', () => {
		const el = fakeEl();
		const mark = createTapeMark(el as unknown as HTMLElement, 'row');
		expect(el.hidden).toBe(true);
		expect(el.dataset['look']).toBe('row');
		mark.update(true);
		expect(el.hidden).toBe(false);
		mark.update(false);
		expect(el.hidden).toBe(true);
	});
	it('the shell look is marked for its CSS', () => {
		const el = fakeEl();
		createTapeMark(el as unknown as HTMLElement, 'shell');
		expect(el.dataset['look']).toBe('shell');
	});
	it('a steady frame writes nothing', () => {
		const el = fakeEl();
		const mark = createTapeMark(el as unknown as HTMLElement, 'row');
		mark.update(true);
		const after = el.writes();
		for (let i = 0; i < 10; i++) mark.update(true);
		expect(el.writes()).toBe(after);
	});
	it('off (no element), it does nothing', () => {
		const mark = createTapeMark(null, 'row');
		expect(() => mark.update(true)).not.toThrow();
		expect(mark.shown()).toBe(false);
	});
	it('says whether it is on screen', () => {
		const el = fakeEl();
		const mark = createTapeMark(el as unknown as HTMLElement, 'row');
		expect(mark.shown()).toBe(false);
		mark.update(true);
		expect(mark.shown()).toBe(true);
	});
});
