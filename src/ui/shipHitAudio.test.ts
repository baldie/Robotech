import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createShipHitAudio } from './shipHitAudio';
import { SHIP_BOOM } from '../core/audio/shipBoom';
import { CITY_URLS } from './cityAudio';

class Param {
	value = 0;
	calls: string[] = [];
	setValueAtTime(v: number) {
		this.value = v;
		this.calls.push(`set ${v}`);
	}
	linearRampToValueAtTime(v: number) {
		this.calls.push(`ramp ${v}`);
	}
	exponentialRampToValueAtTime(v: number) {
		this.calls.push(`exp ${v}`);
	}
	setTargetAtTime(v: number) {
		this.calls.push(`target ${v}`);
	}
}
class Node {
	to: unknown[] = [];
	connect(to: unknown) {
		this.to.push(to);
		return to;
	}
	disconnect() {
		this.to = [];
	}
}
class Gain extends Node {
	gain = new Param();
}
class Osc extends Node {
	type = '';
	frequency = new Param();
	started = false;
	onended: (() => void) | null = null;
	start() {
		this.started = true;
	}
	stop() {}
}
class Source extends Node {
	buffer: unknown = null;
	playbackRate = new Param();
	started = false;
	onended: (() => void) | null = null;
	start() {
		this.started = true;
	}
	stop() {}
}
class Filter extends Node {
	type = '';
	frequency = new Param();
	Q = new Param();
}

function world(state = 'running') {
	const out = new Node();
	const made = { osc: [] as Osc[], sources: [] as Source[], filters: [] as Filter[] };
	const ctx = {
		state,
		currentTime: 0,
		createOscillator: () => {
			const o = new Osc();
			made.osc.push(o);
			return o;
		},
		createGain: () => new Gain(),
		createBiquadFilter: () => {
			const f = new Filter();
			made.filters.push(f);
			return f;
		},
		createBufferSource: () => {
			const s = new Source();
			made.sources.push(s);
			return s;
		},
		decodeAudioData: (data: unknown) => Promise.resolve({ url: data })
	};
	return { ctx, out, made };
}

describe('the ship hit boom (#743)', () => {
	beforeEach(() => {
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return 'probably';
				}
			}
		);
		vi.stubGlobal(
			'fetch',
			vi.fn((url: string) => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(url) }))
		);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('is nothing before the bus is built', () => {
		const audio = createShipHitAudio({ bus: () => null });
		expect(() => audio.boom()).not.toThrow();
	});

	it('plays nothing on a suspended context', async () => {
		const w = world('suspended');
		const audio = createShipHitAudio({ bus: () => ({ ctx: w.ctx, out: w.out }) as never });
		audio.warm();
		await new Promise((r) => setTimeout(r, 0));
		audio.boom();
		expect(w.made.osc).toEqual([]);
		expect(w.made.sources).toEqual([]);
	});

	it("is a falling sub under David's heavy crash, pitched down and low-passed", async () => {
		const w = world();
		const audio = createShipHitAudio({ bus: () => ({ ctx: w.ctx, out: w.out }) as never });
		audio.warm();
		await new Promise((r) => setTimeout(r, 0));
		expect(fetch).toHaveBeenCalledWith(CITY_URLS.heavy_concrete_damage.ogg);
		audio.boom();
		expect(w.made.osc).toHaveLength(1);
		const osc = w.made.osc[0]!;
		expect(osc.started).toBe(true);
		expect(osc.frequency.calls).toEqual([
			`set ${SHIP_BOOM.sub.fromHz}`,
			`exp ${SHIP_BOOM.sub.toHz}`
		]);
		expect(w.made.sources).toHaveLength(1);
		const clip = w.made.sources[0]!;
		expect(clip.buffer).toEqual({ url: CITY_URLS.heavy_concrete_damage.ogg });
		expect(clip.playbackRate.value).toBe(SHIP_BOOM.rate);
		expect(clip.started).toBe(true);
		expect(w.made.filters[0]!.type).toBe('lowpass');
		expect(w.made.filters[0]!.frequency.value).toBe(SHIP_BOOM.lowpassHz);
		expect(clip.to).toEqual([w.made.filters[0]]);
	});

	it('is lower and slower than the rumble before a building comes down (#581)', () => {
		expect(SHIP_BOOM.rate).toBeLessThan(0.6);
		expect(SHIP_BOOM.lowpassHz).toBeLessThan(400);
	});
});
