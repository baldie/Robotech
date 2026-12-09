import { describe, expect, it } from 'vitest';
import { createCarAlarmAudio } from './carAlarmAudio';
import { alarmGain, type Sounding } from '../core/audio/carAlarm';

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
class Pan extends Node {
	pan = new Param();
}
class Source extends Node {
	buffer: { length: number } | null = null;
	loop = false;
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

function world() {
	const out = new Node();
	const sources: Source[] = [];
	const gains: Gain[] = [];
	const ctx = {
		state: 'running',
		currentTime: 0,
		sampleRate: 48000,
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
		createBuffer: (_c: number, length: number) => {
			const data = new Float32Array(length);
			return { length, getChannelData: () => data };
		}
	};
	let bus: { ctx: typeof ctx; out: Node } | null = { ctx, out };
	const audio = createCarAlarmAudio({ bus: () => bus as never }, { look: 'whoop' });
	return {
		audio,
		ctx,
		sources,
		gains,
		setBus(b: typeof bus) {
			bus = b;
		},
		loops: () => sources.filter((s) => s.loop && s.started && !s.stopped),
		bleats: () => sources.filter((s) => !s.loop)
	};
}

const ear = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const car = (key: string, x = 10): Sounding<unknown> => ({
	key,
	at: { x, y: 1, z: 0 },
	since: 0
});

describe('createCarAlarmAudio', () => {
	it('loops one voice per sounding alarm, kept across frames, quieter further off', () => {
		const w = world();
		w.audio.frame([car('a', 10), car('b', 300)], [], ear, true);
		expect(w.loops()).toHaveLength(2);
		w.audio.frame([car('a', 10), car('b', 300)], [], ear, true);
		expect(w.loops()).toHaveLength(2);
		const [near, far] = w.gains;
		expect(near!.gain.value).toBeGreaterThan(far!.gain.value);
		expect(near!.gain.value).toBeLessThanOrEqual(alarmGain('whoop'));
	});

	it('fades out one that ran out, and cuts one finished off under its bleat', () => {
		const w = world();
		w.audio.frame([car('a'), car('b')], [], ear, true);
		w.audio.frame([car('b')], [], ear, true);
		expect(w.loops()).toHaveLength(1);
		expect(w.bleats()).toHaveLength(0);
		w.audio.frame([], [car('b')], ear, true);
		expect(w.loops()).toHaveLength(0);
		expect(w.bleats()).toHaveLength(1);
		expect(w.bleats()[0]!.started).toBe(true);
	});

	it('silent out of the city or once the run is over, and nothing without a bus', () => {
		const w = world();
		w.audio.frame([car('a')], [], ear, true);
		w.audio.frame([car('a')], [car('b')], ear, false);
		expect(w.loops()).toHaveLength(0);
		expect(w.bleats()).toHaveLength(0);
		w.setBus(null);
		w.audio.frame([car('c')], [], ear, true);
		expect(w.loops()).toHaveLength(0);
	});

	it('a hidden tab (suspended) starts nothing', () => {
		const w = world();
		w.ctx.state = 'suspended';
		w.audio.frame([car('a')], [], ear, true);
		expect(w.sources).toHaveLength(0);
	});
});
