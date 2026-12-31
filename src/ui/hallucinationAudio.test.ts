import { describe, expect, it, vi } from 'vitest';
import type { HallucinationState } from '../core/earth/hallucination';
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
					...{ state: trapped(5000), dt: 1 / 60, paused: false, ended: false, muted: false },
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
			dt: 1 / 60,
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
			dt: 0.1,
			paused: false,
			ended: false,
			muted: false
		});
		expect(el.playCalls).toBe(0);

		// Trapped: starts once and ramps volume up; repeated frames never spawn a second track.
		for (let i = 0; i < 10; i++) {
			audio.frame({
				state: trapped(i * 100),
				dt: 0.1,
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
			dt: 0.5,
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
				dt: 0.25,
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
			dt: 0.2,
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
			dt: 0.1,
			paused: true,
			ended: false,
			muted: false
		});
		expect(el.paused).toBe(true);

		// Reset stops and rewinds immediately.
		audio.frame({
			state: trapped(2300),
			dt: 0.2,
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

	it('reports an unplayable override and clears its source', () => {
		const el = new FakeAudio();
		const broken = vi.fn();
		const audio = createHallucinationAudio({ element: () => el });
		audio.setOverride('blob:broken-track', broken);
		el.emit('error');
		expect(broken).toHaveBeenCalledTimes(1);
		expect(el.src).toBe('');
	});
});
