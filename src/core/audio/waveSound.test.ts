import { describe, expect, it } from 'vitest';
import { begin, hidden, killAll, play, READY, RIDE, STILL } from '../earth/invidWaves.checks';
import { endlessRun } from '../run';
import { NO_EVENTS } from '../waves/waves';
import { WAVE_SOUND, waveCue, waveSeconds, type WaveCue } from './waveSound';

describe('waveCue (#3453)', () => {
	it('sounds once as each wave sets out, by turns, and once as each is over, in a played run', () => {
		const heard: WaveCue[] = [];
		const listen = (step: Parameters<typeof waveCue>[0]) => {
			const cue = waveCue(step);
			if (cue) heard.push(cue);
		};
		// The one behind you as the run begins has no word of its own.
		let run = play(begin(), 1, RIDE, listen);
		expect(heard).toEqual([]);
		run = hidden(run);
		for (let wave = 0; wave < 3; wave++) {
			run = play(killAll(run), 1, STILL, listen);
			// The third is Earth's last (#3411), over as any is: on into the endless ones.
			run = endlessRun(run);
			run = play(run, 1, READY, listen);
		}
		const { start, over } = WAVE_SOUND;
		expect(heard).toEqual([over, start[1], over, start[0], over, start[1]]);
	});

	it('is quiet at any other word of the waves, such as the rumble in Macross City', () => {
		expect(waveCue({})).toBeNull();
		expect(waveCue({ waves: { ...NO_EVENTS, rumble: true } })).toBeNull();
	});

	it('lasts the 2 to 3 s asked for, and is never cut before it has died away', () => {
		for (const cue of [...WAVE_SOUND.start, WAVE_SOUND.over]) {
			expect(waveSeconds(cue)).toBeGreaterThanOrEqual(2);
			expect(waveSeconds(cue)).toBeLessThanOrEqual(3);
			expect(cue.swellS + cue.fadeS).toBeLessThan(waveSeconds(cue));
		}
	});
});
