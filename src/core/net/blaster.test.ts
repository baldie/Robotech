import { describe, expect, it } from 'vitest';
import type { RunInput } from '../run';
import { hushInput } from './hush';
import { createLatch, latch, replayInput, sampleInput } from './input';

/** Hands off everything but one waiting press of the hand blaster. */
function pressed(): RunInput {
	let waiting = true;
	return {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
		shoot: () => {
			const was = waiting;
			waiting = false;
			return was;
		}
	};
}
const READS = { stick: true, skip: false };

describe('the hand blaster’s press in the input record (#2896)', () => {
	it('is an edge: in one record, and read once by the step', () => {
		const source = pressed();
		const first = sampleInput(source, 0, READS);
		expect(first.presses).toEqual(['shoot']);
		expect(sampleInput(source, 1, READS).presses).toEqual([]);
		const waiting = createLatch();
		latch(waiting, first);
		const step = replayInput(waiting, first);
		expect([step.shoot?.(), step.shoot?.()]).toEqual([true, false]);
	});

	it('is drained and dropped while the chat field is open', () => {
		let open = true;
		const input = hushInput(pressed(), () => open);
		expect(input.shoot?.()).toBe(false);
		open = false;
		expect(input.shoot?.()).toBe(false);
	});
});
