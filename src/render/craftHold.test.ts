import { describe, expect, it } from 'vitest';
import { createCraftHold } from './craftHold';

function rig() {
	const made: string[] = [];
	const hold = createCraftHold([
		(split) => made.push(`shadow ${split}`),
		(split) => made.push(`camera ${split}`)
	]);
	/** A frame, as the scene draws one; what it made. */
	const frame = (split: boolean) => {
		made.length = 0;
		hold.step();
		hold.want(split);
		return [...made];
	};
	return { hold, made, frame };
}

describe('createCraftHold (#2869)', () => {
	it('makes every copy at once for a craft just fitted', () => {
		const { hold, made, frame } = rig();
		expect(frame(false)).toEqual([]);
		hold.now(false);
		expect(made).toEqual(['shadow false', 'camera false']);
		expect(frame(false)).toEqual([]);
	});

	it('makes none in the frame the form changes, then one a frame', () => {
		const { hold, frame } = rig();
		hold.now(false);
		expect(frame(true)).toEqual([]);
		expect(frame(true)).toEqual(['shadow true']);
		expect(frame(true)).toEqual(['camera true']);
		expect(frame(true)).toEqual([]);
	});

	it('ends as last asked when the craft turns back part-way', () => {
		const { hold, frame } = rig();
		hold.now(false);
		frame(true);
		expect(frame(false)).toEqual(['shadow true']);
		// The camera's copy never changed, so only the shadow's is made again.
		expect(frame(false)).toEqual(['shadow false']);
		expect(frame(false)).toEqual([]);
	});
});
