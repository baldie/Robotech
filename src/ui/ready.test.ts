import { describe, expect, it } from 'vitest';
import { createReadySignal, signalBackdrop, type ReadyTarget } from './ready';

describe('createReadySignal', () => {
	it('sets ready on the first frame and counts frames', () => {
		const target: ReadyTarget = {};
		const frame = createReadySignal(target);
		expect(target.__robotechReady).toBeUndefined();
		frame();
		frame();
		frame();
		expect(target).toEqual({ __robotechReady: true, __robotechFrames: 3 });
	});
});

describe('signalBackdrop (#155 review)', () => {
	it('sets the flag once the backdrop settles, not before', async () => {
		const target: ReadyTarget = {};
		let settle!: () => void;
		const done = signalBackdrop(target, new Promise<void>((resolve) => (settle = resolve)));
		expect(target.__robotechBackdrop).toBeUndefined();
		settle();
		await done;
		expect(target.__robotechBackdrop).toBe(true);
	});

	it('sets it even if the backdrop fails', async () => {
		const target: ReadyTarget = {};
		await signalBackdrop(target, Promise.reject(new Error('lost')));
		expect(target.__robotechBackdrop).toBe(true);
	});
});
