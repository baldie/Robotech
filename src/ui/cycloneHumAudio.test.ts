import { describe, expect, it } from 'vitest';
import { ENGINE_OFF, HUMS, type EngineHeard, type HumName } from '../core/audio/cycloneHum';
import { createCycloneHumAudio } from './cycloneHumAudio';

class FakeParam {
	value = 0;
	setTargetAtTime(value: number) {
		this.value = value;
	}
}
class FakeNode {
	gain = new FakeParam();
	frequency = new FakeParam();
	detune = new FakeParam();
	Q = new FakeParam();
	type = '';
	to: unknown[] = [];
	stopped = false;
	onended: (() => void) | null = null;
	connect(to: unknown) {
		this.to.push(to);
	}
	disconnect() {
		this.to = [];
	}
	start() {}
	stop() {
		this.stopped = true;
		this.onended?.();
	}
}
function fakeBus() {
	const nodes: FakeNode[] = [];
	const make = () => {
		const n = new FakeNode();
		nodes.push(n);
		return n;
	};
	const ctx = {
		currentTime: 0,
		createGain: make,
		createOscillator: make,
		createBiquadFilter: make
	};
	const out = new FakeNode();
	return {
		ctx,
		nodes,
		bus: () => ({ ctx, out }) as unknown as { ctx: BaseAudioContext; out: AudioNode },
		/** What reaches the ear: the levels joined to the bus. */
		loud: () => nodes.filter((n) => n.to.includes(out)).reduce((sum, n) => sum + n.gain.value, 0)
	};
}
const ON: EngineHeard = { engine: 'on', speed: 0, boost: 0 };

describe.each(Object.keys(HUMS) as HumName[])('the %s hum played (#2904)', (name) => {
	const ride = () => {
		const fake = fakeBus();
		const audio = createCycloneHumAudio(fake, name);
		const run = (seconds: number, heard: Parameters<typeof audio.frame>[0]) => {
			for (let i = 0; i < seconds * 60; i++) {
				fake.ctx.currentTime += 1 / 60;
				audio.frame(heard);
			}
		};
		return { fake, audio, run };
	};

	it('makes nothing until it is heard, and leaves nothing behind', () => {
		const { fake, audio, run } = ride();
		run(1, { engine: ENGINE_OFF, noticed: 0 });
		expect(fake.nodes).toEqual([]);
		run(3, { engine: ON, noticed: 0 });
		expect(audio.sounding).toEqual({ engine: true, noticed: false });
		const idle = fake.loud();
		run(1, { engine: { ...ON, speed: 1 }, noticed: 0 });
		expect(fake.loud()).toBeGreaterThan(idle);
		run(1, { engine: ENGINE_OFF, noticed: 0 });
		expect(audio.sounding.engine).toBe(false);
		expect(fake.nodes.every((n) => n.to.length === 0)).toBe(true);
	});

	it('dies slowly with the tank, silent while paused and none the further on', () => {
		const { fake, audio, run } = ride();
		run(3, { engine: ON, noticed: 0 });
		run(0.5, { engine: { ...ON, engine: 'dying' }, noticed: 0 });
		const dying = fake.loud();
		expect(dying).toBeGreaterThan(0);
		run(20, null);
		expect(fake.loud()).toBe(0);
		expect(audio.sounding.engine).toBe(true);
		run(0.02, { engine: { ...ON, engine: 'dying' }, noticed: 0 });
		expect(fake.loud()).toBeCloseTo(dying, 1);
		run(HUMS[name].dieS, { engine: { ...ON, engine: 'dying' }, noticed: 0 });
		expect(audio.sounding.engine).toBe(false);
	});

	it('is very low on foot, and only while you are noticed', () => {
		const { fake, audio, run } = ride();
		run(3, { engine: ON, noticed: 0 });
		const idle = fake.loud();
		run(1, { engine: ENGINE_OFF, noticed: 0 });
		run(3, { engine: ENGINE_OFF, noticed: 1 });
		expect(audio.sounding).toEqual({ engine: false, noticed: true });
		expect(fake.loud()).toBeGreaterThan(0);
		expect(fake.loud()).toBeLessThan(idle / 5);
		run(3, { engine: ENGINE_OFF, noticed: 0 });
		expect(audio.sounding.noticed).toBe(false);
	});

	it('tries and gives up on an empty tank', () => {
		const { audio, run } = ride();
		audio.fail();
		run(0.2, { engine: ENGINE_OFF, noticed: 0 });
		expect(audio.sounding.engine).toBe(true);
		run(1, { engine: ENGINE_OFF, noticed: 0 });
		expect(audio.sounding.engine).toBe(false);
	});
});
