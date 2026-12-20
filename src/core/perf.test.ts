import { describe, expect, it } from 'vitest';
import {
	loadPerfCapture,
	PERF_CAPTURE_KEY,
	perfCaptureRow,
	perfCaptureSearch,
	pickPerf,
	savePerfCapture
} from './perf';

function memory(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}

const refusing = {
	getItem: () => {
		throw new Error('blocked');
	},
	setItem: () => {
		throw new Error('blocked');
	},
	removeItem: () => {
		throw new Error('blocked');
	}
};

describe('pickPerf', () => {
	it('is off unless asked', () => {
		expect(pickPerf('')).toBe('off');
		expect(pickPerf('?perf=off')).toBe('off');
		expect(pickPerf('?perf=nonsense')).toBe('off');
	});
	it('reads on and hold', () => {
		expect(pickPerf('?perf=on')).toBe('on');
		expect(pickPerf('?perf=1')).toBe('on');
		expect(pickPerf('?perf= HOLD ')).toBe('hold');
	});
});

describe('Frame capture Dev switch (#1993, #2122)', () => {
	it('is off by default, and remembered on an unlocked device', () => {
		const store = memory();
		expect(loadPerfCapture(store, true)).toBe(false);
		savePerfCapture(store, true);
		expect(store.data.get(PERF_CAPTURE_KEY)).toBe('1');
		expect(loadPerfCapture(store, true)).toBe(true);
		savePerfCapture(store, false);
		expect(store.data.has(PERF_CAPTURE_KEY)).toBe(false);
		expect(loadPerfCapture(store, true)).toBe(false);
	});

	it('is ignored on a locked device, so a friend never keeps it', () => {
		expect(loadPerfCapture(memory({ [PERF_CAPTURE_KEY]: '1' }), false)).toBe(false);
	});

	it('reads a blocked or missing store as off, and never throws', () => {
		expect(loadPerfCapture(refusing, true)).toBe(false);
		expect(loadPerfCapture(null, true)).toBe(false);
		expect(() => savePerfCapture(refusing, true)).not.toThrow();
	});

	it('on: sets perf=on while keeping other link words', () => {
		const search = perfCaptureSearch('', true);
		expect(pickPerf(search)).toBe('on');
		const kept = new URLSearchParams(perfCaptureSearch('?seed=4', true));
		expect(kept.get('seed')).toBe('4');
		expect(pickPerf(`?${kept}`)).toBe('on');
	});

	it('off: leaves the link untouched', () => {
		expect(perfCaptureSearch('', false)).toBe('');
		expect(perfCaptureSearch('?seed=4', false)).toBe('?seed=4');
		expect(pickPerf(perfCaptureSearch('', false))).toBe('off');
	});

	it('a perf= word in the link wins over the stored pick', () => {
		expect(perfCaptureSearch('?perf=off', true)).toBe('?perf=off');
		expect(pickPerf(perfCaptureSearch('?perf=off', true))).toBe('off');
		expect(perfCaptureSearch('?perf=on', false)).toBe('?perf=on');
		expect(perfCaptureSearch('?perf=hold', true)).toBe('?perf=hold');
		expect(pickPerf(perfCaptureSearch('?perf=hold', true))).toBe('hold');
	});

	it('the menu row: the stored pick, a pending reload, the link locking it', () => {
		expect(perfCaptureRow('', false, false)).toMatchObject({
			checked: false,
			locked: false,
			pending: false
		});
		const flipped = perfCaptureRow('', false, true);
		expect(flipped).toMatchObject({ checked: true, locked: false, pending: true });
		expect(flipped.about).toContain('#1993');
		expect(flipped.about).toContain('on after reload');
		const linkedOn = perfCaptureRow('?perf=on', false, false);
		expect(linkedOn).toMatchObject({ checked: true, locked: true, pending: false });
		expect(linkedOn.about).toContain('set by the link (?perf=on)');
		const linkedOff = perfCaptureRow('?perf=off', false, true);
		expect(linkedOff).toMatchObject({ checked: false, locked: true, pending: false });
		expect(linkedOff.about).toContain('set by the link (?perf=off)');
	});
});
