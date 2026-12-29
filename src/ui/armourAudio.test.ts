import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARMOUR_CLIPS, ARMOUR_SOUND } from '../core/audio/armour';
import { ARMOUR_URLS, createArmourAudio } from './armourAudio';

class Param {
	value = 0;
	target = NaN;
	setValueAtTime(v: number) {
		this.value = v;
	}
	linearRampToValueAtTime(v: number) {
		this.target = v;
	}
	exponentialRampToValueAtTime(v: number) {
		this.target = v;
	}
	cancelScheduledValues() {}
}

class Node {
	to: Node | null = null;
	connect(to: Node) {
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

class Filter extends Node {
	type = 'lowpass';
	frequency = new Param();
	Q = new Param();
}

class Source extends Node {
	buffer: { duration: number; url?: string } | null = null;
	playbackRate = new Param();
	started = false;
	stopped = false;
	startAt = NaN;
	offset = NaN;
	duration = NaN;
	onended: (() => void) | null = null;
	start(when = 0, offset = 0, duration = NaN) {
		this.started = true;
		this.startAt = when;
		this.offset = offset;
		this.duration = duration;
	}
	stop() {
		this.stopped = true;
	}
}

class Osc extends Node {
	type = 'sine';
	frequency = new Param();
	started = false;
	stopped = false;
	onended: (() => void) | null = null;
	start() {
		this.started = true;
	}
	stop() {
		this.stopped = true;
	}
}

function fakeEngine() {
	const sources: Source[] = [];
	const oscs: Osc[] = [];
	const filters: Filter[] = [];
	const out = new Node();
	const outside = new Node();
	const ctx = {
		state: 'running',
		currentTime: 0,
		sampleRate: 48000,
		createBuffer(_channels: number, length: number, rate: number) {
			const data = new Float32Array(length);
			return { duration: length / rate, getChannelData: () => data };
		},
		createBufferSource() {
			const s = new Source();
			sources.push(s);
			return s;
		},
		createOscillator() {
			const o = new Osc();
			oscs.push(o);
			return o;
		},
		createGain: () => new Gain(),
		createBiquadFilter() {
			const f = new Filter();
			filters.push(f);
			return f;
		},
		decodeAudioData: (url: string) => Promise.resolve({ duration: 6, url })
	};
	const audio = createArmourAudio(
		{ bus: () => ({ ctx, out, outside }) as never },
		{ random: () => 0.4 }
	);
	return { audio, ctx, sources, oscs, filters, out, outside };
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const asked = vi.fn((url: string) =>
	Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) })
);

beforeEach(() => {
	asked.mockClear();
	vi.stubGlobal('fetch', asked);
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

function reaches(node: Node, target: Node): boolean {
	let cur: Node | null = node;
	for (let i = 0; i < 10 && cur; i++) {
		if (cur === target) return true;
		cur = cur.to;
	}
	return false;
}

describe('createArmourAudio (#3448)', () => {
	it('loads all reused city clips on warm() and routes voices to master (bus.out), never muffled outside', async () => {
		const w = fakeEngine();
		w.audio.warm();
		await settle();
		expect(asked).toHaveBeenCalledTimes(ARMOUR_CLIPS.length);
		expect(Object.keys(ARMOUR_URLS)).toHaveLength(ARMOUR_CLIPS.length);

		w.audio.step('hard');
		// Boot + light servo.
		expect(w.sources).toHaveLength(2);
		for (const s of w.sources) {
			expect(reaches(s, w.out)).toBe(true);
			expect(reaches(s, w.outside)).toBe(false);
		}
	});

	it('plays boot + grass + servo on soft steps and 2 staggered boots + knee + thump on landing', async () => {
		const w = fakeEngine();
		w.audio.warm();
		await settle();

		w.audio.step('soft');
		expect(w.sources).toHaveLength(3);

		w.sources.length = 0;
		w.oscs.length = 0;
		w.audio.land(20, 'hard');
		// 2 boots + knee servo, plus 1 thump oscillator.
		expect(w.sources).toHaveLength(3);
		expect(w.sources[0]!.startAt).toBe(0);
		expect(w.sources[1]!.startAt).toBeCloseTo(ARMOUR_SOUND.land.staggerS, 6);
		expect(w.oscs).toHaveLength(1);
	});

	it('plays plate knock + 2 ring tones on blow, guards rapid bursts, and cuts ringing blow on next hit', async () => {
		const w = fakeEngine();
		w.audio.warm();
		await settle();

		w.audio.blow();
		expect(w.sources).toHaveLength(1);
		expect(w.oscs).toHaveLength(2);
		const firstSrc = w.sources[0]!;

		// Inside gapS: ignored.
		w.ctx.currentTime = 0.05;
		w.audio.blow();
		expect(w.sources).toHaveLength(1);

		// Past gapS: cuts first voice and starts next.
		w.ctx.currentTime = 0.2;
		w.audio.blow();
		expect(firstSrc.stopped).toBe(true);
		expect(w.sources).toHaveLength(2);
		expect(w.oscs).toHaveLength(4);
	});

	it('plays road vs dirt skid, crossfades on surface switch, and fades out when skid stops or resets', async () => {
		const w = fakeEngine();
		w.audio.warm();
		await settle();

		w.audio.skid({ surface: 'road', speed: 25 });
		// Road scrape clip + spark crackle noise.
		expect(w.sources).toHaveLength(2);
		const roadSources = [...w.sources];

		// Continuing on the same surface within gapS does not retrigger.
		w.ctx.currentTime = 0.2;
		w.audio.skid({ surface: 'road', speed: 22 });
		expect(w.sources).toHaveLength(2);

		// Switching off the road onto dirt immediately stops road voice and starts dirt spray.
		w.ctx.currentTime = 0.25;
		w.audio.skid({ surface: 'dirt', speed: 20 });
		expect(roadSources.every((s) => s.stopped)).toBe(true);
		expect(w.sources).toHaveLength(4);
		const dirtSources = w.sources.slice(2);

		// Ending the skid fades out the active dirt voice cleanly.
		w.ctx.currentTime = 0.35;
		w.audio.skid(null);
		expect(dirtSources.every((s) => s.stopped)).toBe(true);
	});

	it('stopping while one skid take runs into the next fades both', async () => {
		const w = fakeEngine();
		w.audio.warm();
		await settle();
		w.audio.skid({ surface: 'road', speed: 25 });
		const first = [...w.sources];
		w.ctx.currentTime = ARMOUR_SOUND.skid.gapS + 0.01;
		w.audio.skid({ surface: 'road', speed: 25 });
		expect(w.sources.length).toBeGreaterThan(first.length);
		expect(first.some((s) => s.stopped)).toBe(false);
		w.audio.skid(null);
		expect(w.sources.every((s) => s.stopped)).toBe(true);
	});

	it('is silent with no bus or a suspended context, and stop() halts active voices', async () => {
		const silent = createArmourAudio({ bus: () => null });
		silent.warm();
		silent.step('hard');
		silent.land(10, 'hard');
		silent.blow();
		silent.skid({ surface: 'road', speed: 20 });
		expect(asked).not.toHaveBeenCalled();

		const w = fakeEngine();
		w.audio.warm();
		await settle();
		w.audio.blow();
		w.audio.skid({ surface: 'dirt', speed: 18 });
		w.audio.stop();
		expect(w.sources.every((s) => s.stopped)).toBe(true);

		w.sources.length = 0;
		w.ctx.state = 'suspended';
		w.audio.step('hard');
		w.audio.blow();
		w.audio.skid({ surface: 'road', speed: 20 });
		expect(w.sources).toHaveLength(0);
	});
});
