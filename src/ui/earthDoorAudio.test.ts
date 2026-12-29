import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	GARAGE_DOOR_SOUND,
	TAILGATE_SOUND,
	garageDoorGain,
	tailgateGain
} from '../core/audio/earthDoors';
import type { Ear } from '../core/audio/intruder';
import { EARTH_DOOR_URLS, createEarthDoorAudio } from './earthDoorAudio';

class FakeParam {
	value = 0;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.events.push(['ramp', v, t]);
	}
	setTargetAtTime(v: number, t: number, tau: number) {
		this.events.push(['target', v, t + tau]);
	}
	cancelScheduledValues(t: number) {
		this.events.push(['cancel', 0, t]);
	}
}

class FakeNode {
	connected: unknown[] = [];
	disconnected = false;
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
	disconnect() {
		this.disconnected = true;
	}
}

class FakeGain extends FakeNode {
	gain = new FakeParam();
}

class FakePanner extends FakeNode {
	pan = new FakeParam();
}

class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	startedAt: number | null = null;
	startedOffset: number | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(when = 0, offset = 0) {
		this.startedAt = when;
		this.startedOffset = offset;
	}
	stop(when = 0) {
		this.stoppedAt = when;
	}
}

class FakeContext {
	state = 'running';
	currentTime = 0;
	sources: FakeSource[] = [];
	createGain() {
		return new FakeGain();
	}
	createStereoPanner() {
		return new FakePanner();
	}
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { url?: string }) {
		const url = data.url ?? '';
		const duration = url.includes('tailgate_down')
			? 0.71
			: url.includes('tailgate_up')
				? 2.665
				: 2.25;
		return Promise.resolve({ url, duration });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const EAR_NORTH: Ear = {
	eye: { x: 0, y: 2, z: 0 },
	target: { x: 0, y: 2, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('createEarthDoorAudio (#3460)', () => {
	let ctx: FakeContext;
	let out: FakeNode;
	let fetched: string[];

	beforeEach(() => {
		ctx = new FakeContext();
		out = new FakeNode();
		fetched = [];
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return 'probably';
				}
			}
		);
		vi.stubGlobal('fetch', (url: string) => {
			fetched.push(url);
			return Promise.resolve({
				ok: true,
				arrayBuffer: () => Promise.resolve(Object.assign(new ArrayBuffer(8), { url }))
			});
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('plays earth_garage_door panned toward the garage and tracks the camera live as it turns', async () => {
		const audio = createEarthDoorAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual([
			EARTH_DOOR_URLS.earth_garage_door.ogg,
			EARTH_DOOR_URLS.earth_tailgate_down.ogg,
			EARTH_DOOR_URLS.earth_tailgate_up.ogg
		]);

		// Garage 250 m to the right of the pilot.
		ctx.currentTime = 3;
		audio.garage({ x: 250, y: 2, z: 0 }, EAR_NORTH);
		expect(ctx.sources).toHaveLength(1);
		const [source] = ctx.sources;
		expect(source!.buffer!.url).toBe(EARTH_DOOR_URLS.earth_garage_door.ogg);
		expect(source!.startedAt).toBe(3);
		expect(source!.startedOffset).toBe(0);

		const env = source!.connected[0] as FakeGain;
		const level = env.connected[0] as FakeGain;
		const pan = level.connected[0] as FakePanner;
		expect(pan.connected).toEqual([out]);
		expect(level.gain.value).toBeCloseTo(garageDoorGain(250), 9);
		expect(pan.pan.value).toBeGreaterThan(0.5);

		// Pilot turns 180° around (facing -z): the garage at +x is now to their left.
		ctx.currentTime = 3.5;
		audio.frame({
			eye: { x: 0, y: 2, z: 0 },
			target: { x: 0, y: 2, z: -10 },
			up: { x: 0, y: 1, z: 0 }
		});
		expect(pan.pan.events.at(-1)?.[1]).toBeLessThan(-0.5);

		source!.onended!();
		expect(source!.disconnected).toBe(true);
		expect(env.disconnected).toBe(true);
		expect(level.disconnected).toBe(true);
		expect(pan.disconnected).toBe(true);
	});

	it('plays tailgate down and up, fading out a prior voice on the same truck on reversal', async () => {
		const audio = createEarthDoorAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();

		ctx.currentTime = 1;
		audio.tailgate({ truck: 0, kind: 'down', at: { x: 0, y: 1, z: 5 } }, EAR_NORTH);
		expect(ctx.sources).toHaveLength(1);
		const [down] = ctx.sources;
		expect(down!.buffer!.url).toBe(EARTH_DOOR_URLS.earth_tailgate_down.ogg);
		expect(((down!.connected[0] as FakeGain).connected[0] as FakeGain).gain.value).toBeCloseTo(
			tailgateGain('down', Math.hypot(0, -1, 5)),
			9
		);

		// Player pulls away mid-drop: the old down voice fades out and up starts.
		ctx.currentTime = 1.4;
		audio.tailgate({ truck: 0, kind: 'up', at: { x: 0, y: 1, z: 5 } }, EAR_NORTH);
		expect(down!.stoppedAt).toBeCloseTo(1.4 + TAILGATE_SOUND.fadeOutS * 2, 6);
		expect(ctx.sources).toHaveLength(2);
		expect(ctx.sources[1]!.buffer!.url).toBe(EARTH_DOOR_URLS.earth_tailgate_up.ogg);
	});

	it('queues a cue arriving before decode finishes and starts it once decoded within the late window', async () => {
		const audio = createEarthDoorAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		ctx.currentTime = 0.5;
		audio.garage({ x: 180, y: 2, z: 0 }, EAR_NORTH);
		expect(ctx.sources).toHaveLength(0);

		ctx.currentTime = 0.6;
		await settle();
		await settle();
		expect(ctx.sources).toHaveLength(1);
		expect(ctx.sources[0]!.buffer!.url).toBe(EARTH_DOOR_URLS.earth_garage_door.ogg);
		expect(ctx.sources[0]!.startedOffset).toBeCloseTo(0.1, 6);
	});

	it('skips silent out-of-range tailgates, falls back to AAC, and stops active voices on restart', async () => {
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return '';
				}
			}
		);
		const audio = createEarthDoorAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual([
			EARTH_DOOR_URLS.earth_garage_door.aac,
			EARTH_DOOR_URLS.earth_tailgate_down.aac,
			EARTH_DOOR_URLS.earth_tailgate_up.aac
		]);

		// Beyond tailgate reach (60 m): no voice allocated.
		audio.tailgate({ truck: 1, kind: 'down', at: { x: 100, y: 1, z: 0 } }, EAR_NORTH);
		expect(ctx.sources).toHaveLength(0);

		ctx.currentTime = 5;
		audio.garage({ x: 100, y: 2, z: 0 }, EAR_NORTH);
		expect(ctx.sources).toHaveLength(1);
		expect(ctx.sources[0]!.buffer!.url).toBe(EARTH_DOOR_URLS.earth_garage_door.aac);

		ctx.currentTime = 5.3;
		audio.stop();
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(5.3 + GARAGE_DOOR_SOUND.fadeOutS * 2, 6);
	});
});
