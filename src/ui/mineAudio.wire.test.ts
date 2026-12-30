import { beforeEach, describe, expect, it, vi } from 'vitest';

const audio = vi.hoisted(() => ({ warm: vi.fn(), step: vi.fn(), stop: vi.fn(), made: vi.fn() }));
vi.mock('./mineAudio', () => ({
	createMineAudio: () => {
		audio.made();
		return audio;
	}
}));

import { mineStepCues } from '../core/audio/mines';
import { begin, DROP, lyingIn, play, rules, STAND } from '../core/earth/mines.checks';
import { placePilot } from '../core/onfoot/placePilot';
import { hands } from '../core/players/hands.checks';
import type { Run, RunStep } from '../core/run';
import wireMineAudio from './mineAudio.wire';
import type { SoundFrameCtx, SoundStepCtx, SoundWireDeps } from './soundWire';

/** The Use pressed, as a tap. */
const USE = hands({ exit: () => true });
const wire = () => wireMineAudio({ engine: {} } as unknown as SoundWireDeps);
const frame = (run: object) => ({ run }) as unknown as SoundFrameCtx;
const step = (s: Partial<RunStep>) => ({ step: s, ear: null }) as unknown as SoundStepCtx;

beforeEach(() => void vi.clearAllMocks());

describe('wireMineAudio (#3458)', () => {
	it('never loads where there are no mines (Macross City and space)', () => {
		const w = wire();
		w.frame!(frame({}));
		w.step!(step({ hand: { picked: 'kit' } }));
		expect(audio.made).not.toHaveBeenCalled();
	});

	it('hears a mine taken off the ground in play, once, and one put back down not at all', async () => {
		const w = wire();
		const start: Run = begin();
		w.frame!(frame(start));
		await vi.waitFor(() => expect(audio.warm).toHaveBeenCalled());

		const lies = lyingIn(start)[0]!.at;
		const beside = placePilot(start, rules, { ...lies, z: lies.z - 0.6 }, 0);
		const taken = play(beside, 500, (t) => (t === 0 ? USE : STAND));
		const down = play(taken.at(-1)!.run, 100, (t) => (t === 0 ? DROP : STAND));
		expect(down[0]!.hand?.dropped).toBe('mine');
		for (const s of [...taken, ...down]) w.step!(step(s));
		expect(audio.step).toHaveBeenCalledTimes(1);
		const [heard, ear] = audio.step.mock.calls[0]!;
		expect(mineStepCues(heard, ear).map((c) => c.clip)).toEqual(['boombox_disc_insert']);
	});
});
