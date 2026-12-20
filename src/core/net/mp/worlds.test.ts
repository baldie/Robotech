import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../experiments';
import { SEAT_COLOURS } from './colour';
import { createRoom } from './room';

describe('mpjoin switch and colour pick (#2213)', () => {
	it('registers mpjoin in Experimental, off by default', () => {
		const exp = EXPERIMENTS.find((e) => e.param === 'mpjoin');
		expect(exp).toBeDefined();
		expect(exp?.label).toBe('Multiplayer: title and world list');
		expect(exp?.options[0]?.value).toBeNull();
		expect(exp?.options[0]?.label).toBe('Off');
		expect(exp?.options.some((o) => o.value === 'on')).toBe(true);
	});

	it('room hello honours a free colour pick and falls back to lowest free when taken', () => {
		const room = createRoom({ seed: 42 });
		const red = SEAT_COLOURS[0]!.hex;
		const blue = SEAT_COLOURS[1]!.hex;
		const green = SEAT_COLOURS[2]!.hex;

		const out1 = room.receive(1, { kind: 'hello', v: 7, name: 'A', colour: blue });
		expect(out1[0]?.message.kind).toBe('welcome');
		expect(room.roster[0]?.colour).toBe(blue);

		const out2 = room.receive(2, { kind: 'hello', v: 7, name: 'B', colour: blue });
		expect(out2[0]?.message.kind).toBe('welcome');
		expect(room.roster.find((r) => r.name === 'B')?.colour).toBe(red);

		const out3 = room.receive(3, { kind: 'hello', v: 7, name: 'C', colour: green });
		expect(out3[0]?.message.kind).toBe('welcome');
		expect(room.roster.find((r) => r.name === 'C')?.colour).toBe(green);
	});
});
