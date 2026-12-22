import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALARM_URLS, createCarAlarmAudio } from './carAlarmAudio';
import { ALARM_CHOKE, alarmClip, alarmGain, type Sounding } from '../core/audio/carAlarm';

class Param {
	value = 0;
	targets: number[] = [];
	setValueAtTime(v: number) {
		this.value = v;
	}
	linearRampToValueAtTime(v: number) {
		this.targets.push(v);
	}
	exponentialRampToValueAtTime(v: number) {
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
class Pan extends Node {
	pan = new Param();
}
class Source extends Node {
	buffer: { url: string } | null = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	playbackRate = new Param();
	started = false;
	offset = 0;
	stopped = false;
	onended: (() => void) | null = null;
	start(...args: number[]) {
		this.started = true;
		this.offset = args[1] ?? 0;
	}
	stop() {
		this.stopped = true;
	}
}

const NAMES = Object.fromEntries(
	Object.entries(ALARM_URLS).map(([clip, u]) => [u.ogg, clip])
) as Record<string, string>;

function world() {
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
		createStereoPanner: () => new Pan(),
		decodeAudioData: (data: unknown) => Promise.resolve({ url: data as string })
	};
	let bus: { ctx: typeof ctx; out: Node } | null = { ctx, out };
	const audio = createCarAlarmAudio({ bus: () => bus as never });
	return {
		audio,
		ctx,
		sources,
		gains,
		setBus(b: typeof bus) {
			bus = b;
		},
		loops: () => sources.filter((s) => s.loop && s.started && !s.stopped)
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

const ear = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const car = (key: string, x = 10, z = 0): Sounding<unknown> => ({
	key,
	at: { x, y: 1, z },
	since: 0
});

/** A world whose recordings have decoded. */
async function ready() {
	const w = world();
	w.audio.frame([], [], ear, true);
	await settle();
	return w;
}

describe('createCarAlarmAudio', () => {
	it('loops each car its own recording, from its loop points, one voice per alarm', async () => {
		const w = await ready();
		const cars = [car('a', 10), car('b', 300), car('c', 37, 91)];
		w.audio.frame(cars, [], ear, true);
		w.audio.frame(cars, [], ear, true);
		expect(w.loops()).toHaveLength(3);
		w.loops().forEach((s, i) => {
			const clip = alarmClip(cars[i]!.at);
			expect(NAMES[s.buffer!.url]).toBe(clip);
			expect(s.loopStart).toBe(ALARM_URLS[clip].at.start);
			expect(s.loopEnd).toBe(ALARM_URLS[clip].at.end);
			expect(s.offset).toBe(ALARM_URLS[clip].at.start);
		});
		const [near, far] = w.gains;
		expect(near!.gain.value).toBeGreaterThan(far!.gain.value);
		expect(near!.gain.value).toBeLessThanOrEqual(alarmGain(alarmClip(cars[0]!.at)));
	});

	it('sounds nothing until its recordings decode', () => {
		const w = world();
		w.audio.frame([car('a')], [], ear, true);
		expect(w.loops()).toHaveLength(0);
	});

	it('fades out one that ran out; one finished off chokes, its pitch falling', async () => {
		const w = await ready();
		w.audio.frame([car('a'), car('b')], [], ear, true);
		const [a, b] = w.loops();
		w.audio.frame([car('b')], [], ear, true);
		expect(w.loops()).toEqual([b]);
		expect(a!.playbackRate.targets).toEqual([]);
		w.audio.frame([], [car('b')], ear, true);
		expect(w.loops()).toHaveLength(0);
		expect(b!.playbackRate.targets).toEqual([ALARM_CHOKE.pitchTo]);
		// No separate bleat: the choke is the alarm's own sound.
		expect(w.sources).toHaveLength(2);
	});

	it('silent out of the city or once the run is over, and nothing without a bus', async () => {
		const w = await ready();
		w.audio.frame([car('a')], [], ear, true);
		w.audio.frame([car('a')], [car('b')], ear, false);
		expect(w.loops()).toHaveLength(0);
		w.setBus(null);
		w.audio.frame([car('c')], [], ear, true);
		expect(w.loops()).toHaveLength(0);
	});

	it('a hidden tab (suspended) starts nothing', async () => {
		const w = await ready();
		w.ctx.state = 'suspended';
		w.audio.frame([car('a')], [], ear, true);
		expect(w.sources).toHaveLength(0);
	});
});
