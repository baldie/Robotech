// Protoculture flying to the pilot (#3436), heard: a stream of it is one voice that climbs.
import { describe, expect, it } from 'vitest';
import { createGather, GATHER, gatherHz } from './gatherAudio';

class Param {
	readonly goes: number[] = [];
	setValueAtTime(v: number) {
		this.goes.push(v);
	}
	setTargetAtTime(v: number) {
		this.goes.push(v);
	}
	cancelScheduledValues() {}
}
function setup() {
	const tones: { frequency: Param; stops: number[] }[] = [];
	const node = () => ({ connect() {}, disconnect() {} });
	const ctx = {
		createGain: () => ({ ...node(), gain: new Param() }),
		createOscillator: () => {
			const o = {
				...node(),
				frequency: new Param(),
				stops: [] as number[],
				start() {},
				stop: (t: number) => o.stops.push(t)
			};
			tones.push(o);
			return o;
		}
	};
	return { tones, play: createGather(ctx as unknown as BaseAudioContext, {} as AudioNode) };
}

describe('the sound of what flies to the pilot (#3436)', () => {
	it('forty-eight at once are one tone, climbing and never falling, up to a most', () => {
		const { tones, play } = setup();
		for (let k = 0; k < 48; k++) play(k * 0.04, false);
		expect(tones).toHaveLength(1);
		const hz = tones[0]!.frequency.goes;
		expect(hz).toEqual([...hz].sort((a, b) => a - b));
		expect(hz.at(-1)).toBe(gatherHz(GATHER.most));
		expect(hz.at(-1)).toBeLessThan(4000);
	});

	it('starts from the bottom again once it has died away', () => {
		const { tones, play } = setup();
		play(0, false);
		play(0.1, false);
		play(5, false);
		expect(tones).toHaveLength(2);
		expect(tones[1]!.frequency.goes.at(-1)).toBe(GATHER.from);
		expect(tones[0]!.stops.at(-1)).toBeLessThan(1);
	});
});
