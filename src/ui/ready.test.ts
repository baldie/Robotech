import { describe, expect, it } from 'vitest';
import { createReadySignal, type ReadyTarget } from './ready';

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
