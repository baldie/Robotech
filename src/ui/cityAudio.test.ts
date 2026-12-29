import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BED, CITY_URLS, createCityAudio } from './cityAudio';
import { CITY_BED_GAIN, CITY_LIMITS, CITY_VOICES } from '../core/audio/city';

class Param {
	value = 0;
	targets: number[] = [];
	setValueAtTime(v: number) {
		this.value = v;
	}
	linearRampToValueAtTime(v: number) {
		this.targets.push(v);
	}
	setTargetAtTime(v: number) {
		this.targets.push(v);
	}
	cancelScheduledValues() {}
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
	buffer: { url: string } | null = null;
	playbackRate = new Param();
	loop = false;
	loopStart = 0;
	loopEnd = 0;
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

const NAMES = Object.fromEntries(
	Object.entries(CITY_URLS).map(([clip, u]) => [u.ogg, clip])
) as Record<string, string>;

function world(options: { bed?: boolean } = {}) {
	const out = new Node();
	const sources: Source[] = [];
	const gains: Gain[] = [];
	const ctx = {
		state: 'running',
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
		decodeAudioData: (data: unknown) => Promise.resolve({ url: data as string })
	};
	let bus: { ctx: typeof ctx; out: Node } | null = { ctx, out };
	const audio = createCityAudio(
		{ bus: () => bus as never },
		{ lowPower: false, random: () => 0.5, ...options }
	);
	return {
		audio,
		ctx,
		out,
		sources,
		gains,
		setBus(b: typeof bus) {
			bus = b;
		},
		/** The sources playing a clip, by file name. */
		clips: () => sources.filter((s) => !s.loop).map((s) => NAMES[s.buffer!.url]),
		beds: () => sources.filter((s) => s.loop)
	};
}

/** Lets the fetch and decode promises settle. */
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
	vi.stubGlobal(
		'fetch',
		vi.fn((url: string) => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) }))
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

describe('the city’s sounds on the engine’s bus (#225)', () => {
	it('fetches a building’s collapse only once asked for, ahead of it (#581)', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		const fetched = () => vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
		expect(fetched()).not.toContain(CITY_URLS.building_collapse.ogg);
		expect(fetched()).toContain(CITY_URLS.heavy_concrete_damage.ogg);
		// A building rumbles: its collapse is fetched, and plays when it comes down.
		w.audio.prime('collapse');
		await settle();
		expect(fetched().filter((u) => u === CITY_URLS.building_collapse.ogg)).toHaveLength(1);
		w.audio.hear([{ event: 'collapse', distance: 300, pan: 0.5 }]);
		w.audio.frame(10, true, false);
		expect(w.clips()).toEqual(['building_collapse']);
		w.audio.prime('collapse');
		await settle();
		expect(fetched().filter((u) => u === CITY_URLS.building_collapse.ogg)).toHaveLength(1);
	});

	it("fetches a wooden house's splinters only for Earth, which asks before the first hit (#3454)", async () => {
		const splinters = () =>
			vi.mocked(fetch).mock.calls.filter((c) => /wood_splinter/.test(String(c[0]))).length;
		const macross = world();
		macross.audio.frame(0, true, false);
		await settle();
		expect(splinters()).toBe(0);
		const earth = world();
		earth.audio.prime('timber');
		earth.audio.frame(0, true, false);
		await settle();
		expect(splinters()).toBe(3);
		earth.audio.hear([{ event: 'timberBurst', distance: 5 }]);
		earth.audio.frame(10, true, false);
		expect(earth.clips()[0]).toMatch(/wood_splinter/);
	});

	it('stays silent, and queues nothing, until the bus exists', async () => {
		const w = world();
		w.setBus(null);
		w.audio.hear([{ event: 'car', distance: 5 }]);
		w.audio.frame(0, true, false);
		await settle();
		expect(w.sources).toEqual([]);
		w.setBus({ ctx: w.ctx, out: w.out });
		w.audio.frame(100, true, false);
		await settle();
		w.audio.frame(200, true, false);
		expect(w.clips()).toEqual([]);
	});

	it('plays what was heard once it has decoded, into the bus and nowhere else', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		w.audio.hear([{ event: 'prop', distance: 5 }]);
		w.audio.frame(10, true, false);
		expect(w.clips()[0]).toMatch(/generic_damage/);
		const source = w.sources.find((s) => !s.loop)!;
		const gain = source.to as Gain;
		expect(gain).toBeInstanceOf(Gain);
		// The mute is the engine's master, which is `out`: nothing plays around it.
		expect(gain.to).toBe(w.out);
		expect(source.started).toBe(true);
	});

	it('plays the street into the outside bus, and a hit on the pilot’s building into the thump (#719)', async () => {
		const w = world();
		const outside = new Node();
		const thump = new Node();
		w.setBus({ ctx: w.ctx, out: w.out, outside, thump } as never);
		w.audio.frame(0, true, false);
		await settle();
		w.audio.frame(1, true, false);
		expect((w.beds()[0]!.to as Gain).to).toBe(outside);
		w.audio.hear([{ event: 'prop', distance: 5 }]);
		w.audio.frame(1000, true, false);
		w.audio.hear([{ event: 'wall', distance: 5, inside: true }]);
		w.audio.frame(2000, true, false);
		const shots = w.sources.filter((s) => !s.loop).map((s) => (s.to as Gain).to);
		expect(shots).toEqual([outside, thump]);
	});

	it('holds a round in flight until it lands', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		w.audio.hear([{ event: 'wall', distance: 30 }], 400);
		w.audio.frame(100, true, false);
		expect(w.clips()).toEqual([]);
		w.audio.frame(400, true, false);
		expect(w.clips()).toEqual(['concrete_damage']);
	});

	it('sounds nothing, and queues nothing, while the context is suspended (a hidden tab)', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		w.ctx.state = 'suspended';
		w.audio.hear([{ event: 'heavy', distance: 5 }]);
		w.audio.frame(10, true, false);
		expect(w.beds()).toEqual([]);
		w.ctx.state = 'running';
		w.audio.frame(2000, true, false);
		// The blow is gone, not stored for later; the bed picks up again.
		expect(w.clips()).toEqual([]);
		expect(w.beds()).toHaveLength(1);
	});

	it('caps a class’s voices, letting the oldest go', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		const cap = CITY_LIMITS.prop.voices.desktop;
		for (let i = 0; i < cap + 3; i++) {
			w.audio.hear([{ event: 'prop', distance: 5 }]);
			w.audio.frame(1000 + i * 100, true, false);
		}
		const sounding = w.sources.filter((s) => !s.loop && !s.stopped);
		expect(sounding).toHaveLength(cap);
		expect(w.sources.filter((s) => s.stopped)).toHaveLength(3);
	});

	it('caps every voice across the classes', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		const events = ['car', 'treeLarge', 'prop', 'wall', 'heavy', 'roof'] as const;
		let t = 1000;
		for (let round = 0; round < 4; round++)
			for (const event of events) {
				w.audio.hear([{ event, distance: 5 }]);
				w.audio.frame((t += 400), true, false);
			}
		expect(w.sources.filter((s) => !s.loop && !s.stopped).length).toBeLessThanOrEqual(
			CITY_VOICES.desktop
		);
	});

	it('alternates the cars through the player', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		for (let i = 0; i < 4; i++) {
			w.audio.hear([{ event: 'car', distance: 5 }]);
			w.audio.frame(1000 + i * 200, true, false);
		}
		const cars = w.clips();
		for (let i = 1; i < cars.length; i++) expect(cars[i]).not.toBe(cars[i - 1]);
	});
});

describe('the city bed (#225)', () => {
	it('fades in on arriving in the city, looped, on the bus', async () => {
		const w = world();
		w.audio.frame(0, false, false);
		await settle();
		w.audio.frame(10, false, false);
		expect(w.beds()).toEqual([]);
		w.audio.frame(20, true, false);
		const [bed] = w.beds();
		expect(bed).toBeDefined();
		expect(bed!.started).toBe(true);
		const gain = bed!.to as Gain;
		expect(gain.to).toBe(w.out);
		expect(gain.gain.value).toBe(0);
		expect(gain.gain.targets.at(-1)).toBe(CITY_BED_GAIN);
		expect(bed!.loopEnd).toBeGreaterThan(bed!.loopStart);
	});

	it('does not start a second bed while it plays', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		for (let i = 1; i < 10; i++) w.audio.frame(i * 16, true, false);
		expect(w.beds()).toHaveLength(1);
	});

	it('fades out and lets go on leaving the city, and returns on coming back', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		w.audio.frame(10, true, false);
		const first = w.beds()[0]!;
		const gain = first.to as Gain;
		w.audio.frame(20, false, false);
		expect(gain.gain.targets.at(-1)).toBe(0);
		expect(first.stopped).toBe(true);
		w.audio.frame(30, true, false);
		expect(w.beds()).toHaveLength(2);
		expect(w.beds()[1]!.to).not.toBe(gain);
	});

	it('fades out when the run ends, though still in the city', async () => {
		const w = world();
		w.audio.frame(0, true, false);
		await settle();
		w.audio.frame(10, true, false);
		const bed = w.beds()[0]!;
		w.audio.frame(20, true, true);
		expect((bed.to as Gain).gain.targets.at(-1)).toBe(0);
		expect(bed.stopped).toBe(true);
	});

	it('skips fetching and playing the city bed when bed is false (Earth, #3689)', async () => {
		const w = world({ bed: false });
		w.audio.prime('timber');
		w.audio.frame(0, true, false);
		await settle();
		w.audio.frame(10, true, false);
		const fetched = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
		expect(fetched).not.toContain(BED.ogg);
		expect(fetched).not.toContain(BED.aac);
		expect(w.beds()).toEqual([]);
		w.audio.hear([{ event: 'timber', distance: 5 }]);
		w.audio.frame(20, true, false);
		expect(w.clips()[0]).toMatch(/wood_splinter/);
	});
});

describe('a round from one side (#561)', () => {
	it('plays through a panner to that side, and straight to the bus with none', async () => {
		const w = world();
		class Panner extends Node {
			pan = new Param();
		}
		const panners: Panner[] = [];
		const ctx = w.ctx as typeof w.ctx & { createStereoPanner?: () => Panner };
		ctx.createStereoPanner = () => {
			const p = new Panner();
			panners.push(p);
			return p;
		};
		w.audio.frame(0, true, false);
		await settle();
		w.audio.hear([{ event: 'ground', distance: 5, pan: -0.5 }]);
		w.audio.frame(10, true, false);
		expect(w.clips()).toEqual(['concrete_damage']);
		const gain = w.sources.find((s) => !s.loop)!.to as Gain;
		expect(gain.to).toBe(panners[0]);
		expect(panners[0]!.pan.value).toBe(-0.5);
		expect(panners[0]!.to).toBe(w.out);
		w.audio.hear([{ event: 'wall', distance: 5 }]);
		w.audio.frame(20, true, false);
		expect(panners).toHaveLength(1);
		expect((w.sources.filter((s) => !s.loop)[1]!.to as Gain).to).toBe(w.out);
	});
});
