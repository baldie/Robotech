import { describe, expect, it } from 'vitest';
import { ENGINE_OFF, GLASS, type EngineHeard } from '../core/audio/cycloneHum';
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

describe("the Cyclone's hum played (#2904)", () => {
	const ride = () => {
		const fake = fakeBus();
		const audio = createCycloneHumAudio(fake);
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
		run(GLASS.dieS, { engine: { ...ON, engine: 'dying' }, noticed: 0 });
		expect(audio.sounding.engine).toBe(false);
	});

	it('plays a lower, rising noticed hum on foot from step() and tears it down when clear (#3468)', () => {
		const { fake, audio, run } = ride();
		run(3, { engine: ON, noticed: 0 });
		const engineFreqs = fake.nodes
			.filter((n) => n.frequency.value > 0)
			.map((n) => n.frequency.value);
		const idle = fake.loud();
		run(1, { engine: ENGINE_OFF, noticed: 0 });
		expect(audio.sounding).toEqual({ engine: false, noticed: false });

		audio.step(0.3);
		run(1, { engine: ENGINE_OFF });
		expect(audio.sounding).toEqual({ engine: false, noticed: true });
		const early = fake.loud();
		const earlyFilter = fake.nodes.filter((n) => n.type === 'lowpass').at(-1)!.frequency.value;
		expect(early).toBeGreaterThan(0);

		audio.step(1);
		run(1, { engine: ENGINE_OFF });
		const full = fake.loud();
		const fullFilter = fake.nodes.filter((n) => n.type === 'lowpass').at(-1)!.frequency.value;
		expect(full).toBeGreaterThan(early);
		expect(full).toBeLessThan(idle);
		expect(fullFilter).toBeGreaterThan(earlyFilter);
		// Built with NOTICED_HUM's lower fundamental (sub-octave 73-82 Hz), well below Glass's engine partials.
		const noticedMinHz = Math.min(
			...fake.nodes
				.filter((n) => n.to.length > 0 && n.type === 'sine' && n.frequency.value > 20)
				.map((n) => n.frequency.value)
		);
		expect(noticedMinHz).toBeLessThan(Math.min(...engineFreqs.filter((f) => f > 20)));

		// Paused holds it silent without dropping the voice; clear tears it down cleanly.
		run(0.5, null);
		expect(fake.loud()).toBe(0);
		expect(audio.sounding.noticed).toBe(true);
		audio.step(0);
		run(3, { engine: ENGINE_OFF });
		expect(audio.sounding.noticed).toBe(false);
		expect(fake.nodes.every((n) => n.to.length === 0)).toBe(true);
	});

	it('cuts the noticed hum on stop(), and never brings the old level back (#3468, #3791)', () => {
		const { fake, audio, run } = ride();
		audio.step(1);
		run(1, { engine: ENGINE_OFF });
		// Restarted from Pause while spotted: the calm new run starts silent.
		run(0.5, null);
		audio.stop();
		expect(fake.nodes.every((n) => n.to.length === 0)).toBe(true);
		run(1, { engine: ENGINE_OFF });
		expect(audio.sounding).toEqual({ engine: false, noticed: false });
		expect(fake.loud()).toBe(0);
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
