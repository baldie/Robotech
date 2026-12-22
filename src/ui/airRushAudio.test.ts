import { expect, it } from 'vitest';
import { createAirRushAudio, HOWL } from './airRushAudio';

class Param {
	value = 0;
	targets: [number, number][] = [];
	setValueAtTime() {}
	cancelScheduledValues() {}
	setTargetAtTime(v: number, t: number) {
		this.targets.push([v, t]);
	}
}
class Node {
	to: unknown = null;
	gain = new Param();
	pan = new Param();
	frequency = new Param();
	Q = new Param();
	type = '';
	buffer: unknown = null;
	loop = false;
	started = false;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	connect(to: unknown) {
		this.to = to;
		return to;
	}
	disconnect() {
		this.to = null;
	}
	start() {
		this.started = true;
	}
	stop(t: number) {
		this.stoppedAt = t;
	}
}

function fakeEngine() {
	const nodes: Node[] = [];
	const make = () => {
		const n = new Node();
		nodes.push(n);
		return n;
	};
	const ctx = {
		currentTime: 2,
		sampleRate: 100,
		createGain: make,
		createStereoPanner: make,
		createBufferSource: make,
		createBiquadFilter: make,
		createOscillator: make,
		createBuffer: (_: number, n: number) => ({ getChannelData: () => new Float32Array(n) })
	};
	const bus = { ctx: ctx as unknown as AudioContext, out: new Node() as unknown as AudioNode };
	return { nodes, bus: () => bus };
}

it('howls on one voice while the air goes, and is cut dead at the slam (#2583)', () => {
	const engine = fakeEngine();
	const audio = createAirRushAudio(engine);
	audio.frame(0, 0);
	expect(engine.nodes).toHaveLength(0);
	audio.frame(1, 0.4);
	const built = engine.nodes.length;
	audio.frame(0.5, -0.4);
	expect(engine.nodes).toHaveLength(built);
	const running = engine.nodes.filter((n) => n.started);
	expect(running).toHaveLength(1 + HOWL.bands.length);
	expect(engine.nodes[0]!.gain.targets.at(-1)![0]).toBeCloseTo(HOWL.gain * 0.5);
	audio.frame(0, 0);
	expect(engine.nodes[0]!.gain.targets.at(-1)![0]).toBe(0);
	for (const n of running) expect(n.stoppedAt).toBeCloseTo(2 + HOWL.cutS * 2);
	running.find((n) => n.onended)!.onended!();
	expect(engine.nodes.every((n) => n.to === null)).toBe(true);
	// The next raid howls again; with no sound at all, nothing.
	audio.frame(1, 0);
	expect(engine.nodes.length).toBe(2 * built);
	expect(() => createAirRushAudio({ bus: () => null }).frame(1, 0)).not.toThrow();
});
