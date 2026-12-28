import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loops from '../../assets/audio/sfx/loops.json';
import type { FireCity } from '../core/audio/fire';
import type { MovedCar } from '../core/drive';
import type { Run } from '../core/run';
import { createFireAudio } from './fireAudio';

class Param {
	value = 0;
	target = NaN;
	setValueAtTime(v: number) {
		this.value = v;
	}
	linearRampToValueAtTime(v: number) {
		this.target = v;
	}
	setTargetAtTime(v: number) {
		this.target = v;
	}
	cancelScheduledValues() {}
}
class Node {
	to: unknown = null;
	connect(to: unknown) {
		this.to = to;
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
	buffer: unknown = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	offset = NaN;
	stopped = false;
	onended: (() => void) | null = null;
	start(_when: number, offset: number) {
		this.offset = offset;
	}
	stop() {
		this.stopped = true;
	}
}

function world(lowPower = false) {
	const sources: Source[] = [];
	const [out, outside] = [new Node(), new Node()];
	const pans: Pan[] = [];
	const ctx = {
		state: 'running',
		currentTime: 0,
		createBufferSource() {
			const s = new Source();
			sources.push(s);
			return s;
		},
		createGain: () => new Gain(),
		createStereoPanner() {
			const p = new Pan();
			pans.push(p);
			return p;
		},
		decodeAudioData: () => Promise.resolve({})
	};
	const audio = createFireAudio({ bus: () => ({ ctx, out, outside }) as never }, { lowPower });
	return { audio, ctx, sources, pans, outside, live: () => sources.filter((s) => !s.stopped) };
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

const O = { x: 0, y: 0, z: 0 };
const ear = { eye: O, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const run = { clock: 1000, drive: null } as Pick<Run, 'clock' | 'drive' | 'street'>;
const city = { layout: {}, placements: [], ruins: null } as unknown as FireCity;
const car = (id: number, x = 4): MovedCar =>
	({ id, x, y: 0, z: 0, burning: { until: 9000 } }) as MovedCar;

/** A world whose loop has decoded, `cars` burning in it. */
async function burning(cars: MovedCar[], lowPower = false) {
	const w = world(lowPower);
	w.audio.frame(run, cars, city, ear);
	await settle();
	w.audio.frame(run, cars, city, ear);
	return w;
}

describe('createFireAudio (#3452)', () => {
	it('fetches nothing until something burns', async () => {
		const w = await burning([]);
		expect(asked).not.toHaveBeenCalled();
		w.audio.frame(run, [car(1)], city, ear);
		expect(asked).toHaveBeenCalledTimes(1);
	});

	it("loops David's file inside its guards, one voice a fire, behind the walls indoors", async () => {
		const w = await burning([car(1), car(2, 9)]);
		w.audio.frame(run, [car(1), car(2, 9)], city, ear);
		expect(w.sources).toHaveLength(2);
		const { start, end } = loops.fire_crackle_loop;
		for (const s of w.sources) {
			expect([s.loop, s.loopStart, s.loopEnd]).toEqual([true, start, end]);
			expect(s.offset).toBeGreaterThanOrEqual(start);
			expect(s.offset).toBeLessThan(end);
		}
		// Two at once never crackle in step.
		expect(Math.abs(w.sources[0]!.offset - w.sources[1]!.offset)).toBeGreaterThan(1);
		expect(w.pans.every((p) => p.to === w.outside)).toBe(true);
	});

	it('sounds the nearest few, fewer on a phone', async () => {
		const cars = [5, 6, 7, 8, 9].map((x) => car(x, x));
		expect((await burning(cars)).audio.playing).toBe(3);
		expect((await burning(cars, true)).audio.playing).toBe(2);
	});

	it('burns on in the same voice as the car blows, then dies', async () => {
		const w = await burning([car(1)]);
		w.audio.step({ run: run as Run, carBlasts: [{ id: 1, at: O }] });
		w.audio.frame(run, [], city, ear);
		expect(w.sources).toHaveLength(1);
		expect(w.live()).toHaveLength(1);
		const later = { ...run, clock: 60_000 };
		w.audio.step({ run: later as Run });
		w.audio.frame(later, [], city, ear);
		expect(w.live()).toHaveLength(0);
		expect(w.audio.playing).toBe(0);
	});

	it('dies as the run ends or pauses, and starts nothing in a hidden tab', async () => {
		const w = await burning([car(1)]);
		w.audio.frame(run, [car(1)], null, ear);
		expect(w.live()).toHaveLength(0);
		w.ctx.state = 'suspended';
		w.audio.frame(run, [car(1)], city, ear);
		expect(w.live()).toHaveLength(0);
	});
});
