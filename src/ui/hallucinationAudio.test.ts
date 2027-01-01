import { describe, expect, it, vi } from 'vitest';
import type { HallucinationState } from '../core/earth/hallucination';
import { createHitStop, screenFrame } from '../core/feel/hitstop';
import { createHallucinationAudio, type HallucinationAudioElement } from './hallucinationAudio';

class FakeAudio implements HallucinationAudioElement {
	src = '';
	loop = false;
	preload = '';
	currentTime = 0;
	volume = 1;
	muted = false;
	paused = true;
	ended = false;
	playCalls = 0;
	pauseCalls = 0;
	private listeners = new Map<string, (() => void)[]>();
	playError: unknown = null;

	play(): Promise<void> {
		this.playCalls++;
		if (this.playError) return Promise.reject(this.playError);
		this.paused = false;
		return Promise.resolve();
	}

	pause(): void {
		this.pauseCalls++;
		this.paused = true;
	}

	addEventListener(type: string, listener: () => void): void {
		const list = this.listeners.get(type) ?? [];
		list.push(listener);
		this.listeners.set(type, list);
	}

	emit(type: string): void {
		for (const fn of this.listeners.get(type) ?? []) fn();
	}

	removeAttribute(name: string): void {
		if (name === 'src') this.src = '';
	}

	load(): void {}
}

const trapped = (elapsedMs: number): HallucinationState => ({
	phase: 'trapped',
	elapsedMs,
	depth: elapsedMs / 172_000,
	recoveryMs: 0,
	visual: elapsedMs / 172_000,
	impairment: 0
});

const recovering = (depth = 0.5): HallucinationState => ({
	phase: 'recovering',
	elapsedMs: 1000,
	depth,
	recoveryMs: 9500,
	visual: depth * 0.8,
	impairment: 0.8
});

describe('createHallucinationAudio (#3713)', () => {
	it('dips under a voice and comes back, its own fade as it was (#4164)', () => {
		const el = new FakeAudio();
		const audio = createHallucinationAudio({ element: () => el });
		audio.setOverride('blob:song');
		const frames = (n: number, duck?: number) => {
			let heard = 0;
			for (let k = 0; k < n; k++)
				heard = audio.frame({
					...{
						state: trapped(5000),
						frameMs: 1000 / 60,
						paused: false,
						ended: false,
						muted: false
					},
					...(duck === undefined ? {} : { duck })
				});
			return heard;
		};
		frames(60);
		expect(el.volume).toBeCloseTo(1);
		frames(5, 0.25);
		expect(el.volume).toBeGreaterThan(0.25);
		// What the soundtrack makes way for is the song, however loud it is for now.
		expect(frames(60, 0.25)).toBeCloseTo(1);
		expect(el.volume).toBeCloseTo(0.25);
		frames(60, 1);
		expect(el.volume).toBeCloseTo(1);
	});

	it('stays silent and creates no audio element when no swap-in override is loaded', () => {
		const factory = vi.fn(() => new FakeAudio());
		const audio = createHallucinationAudio({ element: factory });
		const heard = audio.frame({
			state: trapped(5000),
			frameMs: 1000 / 60,
			paused: false,
			ended: false,
			muted: false
		});
		expect(heard).toBe(0);
		expect(factory).not.toHaveBeenCalled();
	});

	it('plays the swap-in track once (no loop, no duplicates) and fades smoothly on escape', async () => {
		const created: FakeAudio[] = [];
		const audio = createHallucinationAudio({
			element: () => {
				const el = new FakeAudio();
				created.push(el);
				return el;
			}
		});
		audio.setOverride('blob:earth-hallucination');
		expect(created).toHaveLength(1);
		const el = created[0]!;
		expect(el.loop).toBe(false);

		// Grace phase does not start playback.
		audio.frame({
			state: { phase: 'grace', elapsedMs: 1500, depth: 0, recoveryMs: 0, visual: 0, impairment: 0 },
			frameMs: 100,
			paused: false,
			ended: false,
			muted: false
		});
		expect(el.playCalls).toBe(0);

		// Trapped: starts once and ramps volume up; repeated frames never spawn a second track.
		for (let i = 0; i < 10; i++) {
			audio.frame({
				state: trapped(i * 100),
				frameMs: 100,
				paused: false,
				ended: false,
				muted: false
			});
		}
		await Promise.resolve();
		expect(created).toHaveLength(1);
		expect(el.playCalls).toBe(1);
		expect(el.paused).toBe(false);
		expect(el.volume).toBeCloseTo(1, 5);

		// Escape into recovery: volume fades smoothly down over ~2 s, then pauses & rewinds.
		const midFade = audio.frame({
			state: recovering(0.5),
			frameMs: 500,
			paused: false,
			ended: false,
			muted: false
		});
		expect(midFade).toBeGreaterThan(0);
		expect(midFade).toBeLessThan(1);
		expect(el.paused).toBe(false);

		for (let i = 0; i < 10; i++) {
			audio.frame({
				state: recovering(0.5),
				frameMs: 250,
				paused: false,
				ended: false,
				muted: false
			});
		}
		expect(el.volume).toBe(0);
		expect(el.paused).toBe(true);
		expect(el.currentTime).toBe(0);
	});

	it('respects music mute, pause, end-of-run, and reset cleanly', async () => {
		const el = new FakeAudio();
		const audio = createHallucinationAudio({ element: () => el });
		audio.setOverride('blob:earth-hallucination');

		// Muted: element stays muted and returns 0 ducking level.
		const mutedLevel = audio.frame({
			state: trapped(2000),
			frameMs: 200,
			paused: false,
			ended: false,
			muted: true
		});
		await Promise.resolve();
		expect(el.muted).toBe(true);
		expect(mutedLevel).toBe(0);
		expect(el.paused).toBe(false);

		// Paused: pauses playback.
		audio.frame({
			state: trapped(2200),
			frameMs: 100,
			paused: true,
			ended: false,
			muted: false
		});
		expect(el.paused).toBe(true);

		// Reset stops and rewinds immediately.
		audio.frame({
			state: trapped(2300),
			frameMs: 200,
			paused: false,
			ended: false,
			muted: false
		});
		await Promise.resolve();
		audio.reset();
		expect(el.paused).toBe(true);
		expect(el.volume).toBe(0);
		expect(el.currentTime).toBe(0);
	});

	describe('MIA (#4287)', () => {
		const frames = (
			audio: ReturnType<typeof createHallucinationAudio>,
			n: number,
			over: { mia?: boolean; ended?: boolean; state?: HallucinationState } = {}
		) => {
			for (let i = 0; i < n; i++)
				audio.frame({
					...{ state: trapped(2000), frameMs: 20, paused: false, ended: false, muted: false },
					...over
				});
		};

		it('fades over 5 s, stays silent under the screen, and a retry can play it again', async () => {
			const el = new FakeAudio();
			const audio = createHallucinationAudio({ element: () => el });
			audio.setOverride('blob:song');
			frames(audio, 50);
			await Promise.resolve();
			// The run's end showing over it (Earth's scores) does not cut it short.
			frames(audio, 125, { mia: true, ended: true });
			expect(el.volume).toBeCloseTo(0.5);
			frames(audio, 120, { mia: true });
			expect(el.paused).toBe(false);
			frames(audio, 10, { mia: true });
			expect([el.paused, el.volume]).toEqual([true, 0]);
			frames(audio, 100, { mia: true });
			expect(el.paused).toBe(true);
			audio.reset();
			frames(audio, 50);
			expect([el.paused, el.volume]).toEqual([false, 1]);
		});

		it('where the volume is fixed (iOS) fades through a gain, or stops at once without one', async () => {
			for (const running of [true, false]) {
				const el = new FakeAudio();
				Object.defineProperty(el, 'volume', { get: () => 1, set() {} });
				const gain = { gain: { value: 1 }, connect() {} };
				const ctx = {
					...{ state: 'running', destination: {}, createGain: () => gain },
					createMediaElementSource: () => ({ connect() {} })
				} as unknown as AudioContext;
				const audio = createHallucinationAudio({
					element: () => el,
					context: () => (running ? ctx : null)
				});
				audio.setOverride('blob:song');
				frames(audio, 50);
				await Promise.resolve();
				frames(audio, 125, { mia: true });
				expect(el.paused).toBe(!running);
				if (running) expect(gain.gain.value).toBeCloseTo(0.5);
			}
		});
	});

	it('reports an unplayable override and clears its source', () => {
		const el = new FakeAudio();
		const broken = vi.fn();
		const audio = createHallucinationAudio({ element: () => el });
		audio.setOverride('blob:broken-track', broken);
		el.emit('error');
		expect(broken).toHaveBeenCalledTimes(1);
		expect(el.src).toBe('');
	});

	it('fades over seconds when fed the sim frame time main.ts hands it (#4188)', () => {
		const el = new FakeAudio();
		const audio = createHallucinationAudio({ element: () => el });
		audio.setOverride('blob:earth-hallucination');
		const stop = createHitStop();
		const ms = () =>
			screenFrame(stop, 1000 / 60, { paused: false, held: false, discard: false }).simMs;
		const run = (state: HallucinationState, frames: number, ended = false) => {
			for (let i = 0; i < frames; i++) {
				audio.frame({ state, frameMs: ms(), paused: false, ended, muted: false });
			}
		};
		// In: 0.6 s is 36 frames at 60 fps; after 10 frames it is still well below full.
		run(trapped(5000), 10);
		expect(el.volume).toBeLessThan(0.5);
		run(trapped(5000), 40);
		expect(el.volume).toBe(1);
		// Escape: 2 s is 120 frames; 60 frames in it is about half, not gone.
		run(recovering(0.5), 60);
		expect(el.volume).toBeGreaterThan(0.4);
		expect(el.volume).toBeLessThan(0.6);
		run(recovering(0.5), 62);
		expect(el.volume).toBe(0);
		// Cut on death: 0.35 s is about 21 frames.
		run(trapped(5000), 50);
		run(trapped(5000), 1, true);
		expect(el.volume).toBeGreaterThan(0.9);
		run(trapped(5000), 25, true);
		expect(el.volume).toBe(0);
	});
});
