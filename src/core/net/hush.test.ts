/**
 * While the chat field is open, game keys do not reach the input record
 * (#2239, spec section 10 phase 3: "a test on `sampleInput`'s source").
 */
import { describe, expect, it } from 'vitest';
import type { InputIntent } from '../input/intent';
import type { FootIntent } from '../onfoot';
import type { RunInput } from '../run';
import { hushInput } from './hush';
import { sampleInput } from './input';

const STICK: InputIntent = {
	pitch: 0.5,
	yaw: -0.4,
	roll: 0.3,
	throttle: 0.7,
	boost: true,
	speedBonus: 0.1,
	ground: { turn: 0.6, strafe: -0.6 },
	hop: true,
	crouch: true
};
/** Every field: a new one fails to compile until these hands hold it too (#3294's review). */
const WALK: Required<FootIntent> = {
	forward: 1,
	right: -1,
	turn: 0.2,
	tilt: 0.1,
	sprint: true,
	jump: true,
	up: true,
	crouch: true,
	use: true,
	radar: true,
	gas: true
};

/** A device with every key down and every press waiting once; counts what was drained. */
function busyHands() {
	const drained = new Set<string>();
	const once = (name: string) => () => {
		if (drained.has(name)) return false;
		drained.add(name);
		return true;
	};
	const source: RunInput = {
		launch: once('launch'),
		intent: () => ({ ...STICK, ground: { ...STICK.ground! } }),
		transform: once('transform'),
		transformDown: () => true,
		transformUp: once('transformUp'),
		battloid: once('battloid'),
		fire: () => true,
		aim: () => null,
		look: () => 0.8,
		missile: once('missile'),
		exit: once('exit'),
		exitDown: () => true,
		drop: once('drop'),
		exitUp: once('exitUp'),
		foot: () => ({ ...WALK }),
		skip: once('skip'),
		buy: (item) => once(`buy:${item}`)(),
		ready: once('ready')
	};
	return { source, drained };
}

const READS = { stick: true, skip: true };

describe('the chat field hushes the hands (#2239, spec section 7.3)', () => {
	it('while open: no presses, no fire, the stick and the feet let go, the throttle lever kept', () => {
		const { source } = busyHands();
		const record = sampleInput(
			hushInput(source, () => true),
			7,
			READS
		);
		expect(record.presses).toEqual([]);
		expect(record.held).toEqual({
			fire: false,
			transformDown: false,
			exitDown: false,
			look: 0,
			aim: null
		});
		expect(record.stick?.intent).toEqual({
			pitch: 0,
			yaw: 0,
			roll: 0,
			throttle: 0.7,
			boost: false,
			speedBonus: 0.1,
			ground: { turn: 0, strafe: 0 },
			hop: false,
			crouch: false
		});
		expect(record.stick?.foot).toEqual({
			forward: 0,
			right: 0,
			turn: 0,
			tilt: 0,
			sprint: false,
			jump: false,
			up: false,
			crouch: false,
			use: false,
			radar: false,
			gas: false
		});
		// A press made while typing was drained: it never fires once the field closes.
		let open = true;
		const after = busyHands();
		const hushed = hushInput(after.source, () => open);
		sampleInput(hushed, 1, READS);
		open = false;
		expect(sampleInput(hushed, 2, READS).presses).toEqual([]);
	});

	it('closed, the record is exactly what the hands did: single player is untouched', () => {
		const a = busyHands();
		const b = busyHands();
		const open = { now: true };
		const hushed = hushInput(a.source, () => open.now);
		open.now = false;
		expect(sampleInput(hushed, 3, READS)).toEqual(sampleInput(b.source, 3, READS));
		// And opening it later hushes from that tick on.
		open.now = true;
		expect(sampleInput(hushed, 4, READS).held.fire).toBe(false);
	});
});
