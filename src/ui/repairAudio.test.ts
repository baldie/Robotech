import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepairAudio } from './repairAudio';
import { REPAIR_SOUND, repairGain } from '../core/audio/repair';

class Param {
	value = 0;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.events.push(['ramp', v, t]);
	}
	cancelScheduledValues(t: number) {
		this.events.push(['cancel', 0, t]);
	}
}
class Node {
	to: unknown = null;
	connect(to: unknown) {
		this.to = to;
		return to;
	}
	disconnect() {
		this.to = null;
	}
}
class Gain extends Node {
	gain = new Param();
}
class Source extends Node {
	buffer: unknown = null;
	loop = false;
	startedAt: [number, number] | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(t: number, offset: number) {
		this.startedAt = [t, offset];
	}
	stop(t: number) {
		this.stoppedAt = t;
	}
}

function world() {
	const out = new Node();
	const sources: Source[] = [];
	const gains: Gain[] = [];
	const ctx = {
		currentTime: 0,
		createBufferSource() {
			const s = new Source();
			sources.push(s);
			return s;
		},
		createGain() {
			const g = new Gain();
			gains.push(g);
			return g;
		},
		decodeAudioData: (data: unknown) => Promise.resolve({ data, duration: 3.28 })
	};
	const audio = createRepairAudio({ bus: () => ({ ctx, out }) as never });
	return { audio, ctx, out, sources, gains };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
let fetched: string[] = [];
beforeEach(() => {
	fetched = [];
	vi.stubGlobal(
		'fetch',
		vi.fn((url: string) => {
			fetched.push(url);
			return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) });
		})
	);
	vi.stubGlobal(
		'Audio',
		class {
			canPlayType() {
				return 'probably';
			}
		}
	);
});
afterEach(() => vi.unstubAllGlobals());

describe('createRepairAudio (#754)', () => {
	it('fetches the file once, on warm, and plays nothing until the hold', async () => {
		const w = world();
		w.audio.warm();
		w.audio.frame(false, 0);
		await settle();
		w.audio.frame(false, 0);
		expect(fetched).toHaveLength(1);
		expect(fetched[0]).toMatch(/repair.*\.ogg$/);
		expect(w.sources).toHaveLength(0);
		expect(w.audio.playing).toBe(false);
	});

	it('loops while the key is held, and fades out when it is let go', async () => {
		const w = world();
		w.audio.warm();
		await settle();
		w.audio.frame(true, 0);
		expect(w.sources).toHaveLength(1);
		const s = w.sources[0]!;
		expect(s.loop).toBe(true);
		expect(s.startedAt).toEqual([0, 0]);
		expect(w.audio.playing).toBe(true);
		const g = w.gains[0]!.gain.events;
		expect(g.at(-1)).toEqual(['ramp', repairGain(), REPAIR_SOUND.fadeInS]);
		// Held on: the one voice carries on.
		w.ctx.currentTime = 1;
		w.audio.frame(true, 1000);
		expect(w.sources).toHaveLength(1);
		expect(s.stoppedAt).toBeNull();
		// Let go: it fades and stops.
		w.ctx.currentTime = 1.5;
		w.audio.frame(false, 1500);
		expect(w.audio.playing).toBe(false);
		expect(w.gains[0]!.gain.events.at(-1)).toEqual(['ramp', 0, 1.5 + REPAIR_SOUND.fadeOutS]);
		expect(s.stoppedAt).toBeCloseTo(1.5 + REPAIR_SOUND.fadeOutS + 0.01, 9);
	});

	it('held again, picks up where the hold is in the loop; the ring full, it stops', async () => {
		const w = world();
		w.audio.warm();
		await settle();
		w.audio.frame(true, 0);
		w.audio.frame(false, 2000);
		w.ctx.currentTime = 3;
		w.audio.frame(true, 4000);
		expect(w.sources).toHaveLength(2);
		expect(w.sources[1]!.startedAt![1]).toBeCloseTo(4 - 3.28, 9);
		// Full (main.ts passes filling false once the toolkit is spent).
		w.audio.frame(false, 0);
		expect(w.audio.playing).toBe(false);
		expect(w.sources[1]!.stoppedAt).not.toBeNull();
	});

	it('stays silent with no audio bus, and before the file is in', async () => {
		const silent = createRepairAudio({ bus: () => null });
		silent.warm();
		silent.frame(true, 0);
		expect(silent.playing).toBe(false);
		const w = world();
		w.audio.frame(true, 0);
		expect(w.sources).toHaveLength(0);
		await settle();
		w.audio.frame(true, 100);
		expect(w.sources).toHaveLength(1);
	});
});
