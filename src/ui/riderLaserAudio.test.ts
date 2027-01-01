import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlaster, stepBlaster } from '../core/onfoot/blaster';
import {
	RIDER_LASER_CLIP,
	RIDER_LASER_CLIP_NAMES,
	RIDER_LASER_CLIPS,
	RIDER_LASER_SOUND,
	riderLaserGain,
	type EarthShotClipName
} from '../core/audio/riderLaser';
import { createRiderLaserAudio, lazySfx, RIDER_LASER_URLS } from './riderLaserAudio';

class FakeParam {
	value = 0;
	events: [string, number, number, number?][] = [];
	setValueAtTime(v: number, t: number) {
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.events.push(['ramp', v, t]);
	}
	setTargetAtTime(v: number, t: number, tau: number) {
		this.events.push(['target', v, t, tau]);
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

class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	startedAt: number | null = null;
	stops: number[] = [];
	onended: (() => void) | null = null;
	start(when = 0) {
		this.startedAt = when;
	}
	stop(when = 0) {
		this.stops.push(when);
	}
}

class FakeContext {
	state = 'running';
	currentTime = 0;
	sources: FakeSource[] = [];
	refuse: string[] = [];
	createGain() {
		return new FakeGain();
	}
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { url?: string }) {
		if (this.refuse.some((tag) => data.url?.includes(tag)))
			return Promise.reject(new Error('cannot decode'));
		const clip = RIDER_LASER_CLIP_NAMES.find((name) => data.url?.includes(name));
		const duration = clip ? RIDER_LASER_CLIPS[clip].seconds : RIDER_LASER_CLIP.seconds;
		return Promise.resolve({ url: data.url ?? '', duration });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createRiderLaserAudio (#3708, #3469)', () => {
	let ctx: FakeContext;
	let out: FakeNode;
	let outside: FakeNode;
	let fetched: string[];

	beforeEach(() => {
		ctx = new FakeContext();
		out = new FakeNode();
		outside = new FakeNode();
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

	it('registers both codecs for all eight Earth gun clips in lazySfxFiles discovery', () => {
		expect(lazySfx).toBe(RIDER_LASER_URLS);
		for (const name of RIDER_LASER_CLIP_NAMES) {
			expect(RIDER_LASER_URLS[name].ogg).toMatch(new RegExp(`${name}.*\\.ogg`));
			expect(RIDER_LASER_URLS[name].aac).toMatch(new RegExp(`${name}.*\\.m4a`));
		}
	});

	it('plays a single shot whole onto unmuffled out with edge fades and cleans up on end', async () => {
		const audio = createRiderLaserAudio({
			bus: () => ({
				ctx: ctx as unknown as AudioContext,
				out: out as unknown as AudioNode,
				outside: outside as unknown as AudioNode
			})
		});
		audio.warm();
		await settle();
		await settle();
		// Warming with no name fetches only base rider_laser, not unbought upgrades.
		expect(fetched).toEqual([RIDER_LASER_URLS.rider_laser.ogg]);

		ctx.currentTime = 1;
		expect(audio.fire('armour')).toBe(true);
		expect(ctx.sources).toHaveLength(1);
		const [source] = ctx.sources;
		const env = source!.connected[0] as FakeGain;
		const tail = env.connected[0] as FakeGain;
		expect(tail.connected).toEqual([out]);
		expect(source!.startedAt).toBe(1);
		expect(env.gain.events[0]).toEqual(['set', 0, 1]);
		expect(env.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(riderLaserGain(), 9),
			expect.closeTo(1 + RIDER_LASER_SOUND.fadeInS, 9)
		]);
		expect(env.gain.events.at(-1)).toEqual([
			'ramp',
			0,
			expect.closeTo(1 + RIDER_LASER_CLIP.seconds, 6)
		]);
		// Single shot rings out its full ~2 s tail without ducking or stealing.
		expect(tail.gain.value).toBe(1);
		expect(tail.gain.events).toEqual([]);
		expect(source!.stops).toEqual([]);

		source!.onended!();
		expect(source!.disconnected).toBe(true);
		expect(env.disconnected).toBe(true);
		expect(tail.disconnected).toBe(true);
	});

	it('plays David’s heavier upgrade clips for blaster 1..3 and armour gun 1..3, keeping saddle on one_blast', async () => {
		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		for (const name of RIDER_LASER_CLIP_NAMES) audio.warm(name);
		// Repeated warm calls for already-requested clips do not re-fetch.
		for (const name of RIDER_LASER_CLIP_NAMES) audio.warm(name);
		await settle();
		await settle();
		expect(fetched).toHaveLength(RIDER_LASER_CLIP_NAMES.length);

		const cases: readonly [
			weapon: 'blaster' | 'armour' | 'saddle',
			level: number,
			expected: EarthShotClipName
		][] = [
			['blaster', 0, 'one_blast'],
			['blaster', 1, 'earth_shot_level_1'],
			['blaster', 2, 'earth_shot_level_2'],
			['blaster', 3, 'earth_shot_level_3'],
			['armour', 0, 'rider_laser'],
			['armour', 1, 'earth_armour_shot_level_1'],
			['armour', 2, 'earth_armour_shot_level_2'],
			['armour', 3, 'earth_armour_shot_level_3'],
			['saddle', 0, 'one_blast'],
			['saddle', 3, 'one_blast']
		];
		for (let i = 0; i < cases.length; i++) {
			const [weapon, level, expected] = cases[i]!;
			ctx.currentTime = i * 3;
			expect(audio.fire(weapon, level)).toBe(true);
			const source = ctx.sources[i]!;
			const env = source.connected[0] as FakeGain;
			expect(source.buffer!.url).toBe(RIDER_LASER_URLS[expected].ogg);
			expect(env.gain.events[1]).toEqual([
				'ramp',
				expect.closeTo(riderLaserGain(undefined, expected), 9),
				expect.closeTo(i * 3 + RIDER_LASER_SOUND.fadeInS, 9)
			]);
		}
	});

	it('plays one_blast once for each shot the hand blaster fires, and never for a press too soon (#4275)', async () => {
		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		audio.warm('one_blast');
		await settle();
		await settle();

		// Four presses in a second and a half; the second comes before the gun is ready again.
		const presses = [0, 6, 30, 60];
		let blaster = createBlaster();
		let fired = 0;
		for (let step = 0; step < 90; step++) {
			ctx.currentTime = step / 60;
			const next = stepBlaster(blaster, presses.includes(step), true, 1000 / 60);
			blaster = next.blaster;
			if (next.fires) {
				fired++;
				expect(audio.fire('blaster', 0)).toBe(true);
			}
			expect(ctx.sources).toHaveLength(fired);
		}
		expect(fired).toBe(3);
		for (const source of ctx.sources)
			expect(source.buffer!.url).toBe(RIDER_LASER_URLS.one_blast.ogg);
	});

	it('falls back to decoded rider_laser while one_blast decodes', async () => {
		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		expect(audio.fire('blaster', 0)).toBe(true);
		expect(ctx.sources).toHaveLength(1);
		expect(ctx.sources[0]!.buffer!.url).toBe(RIDER_LASER_URLS.rider_laser.ogg);
	});

	it('falls back to decoded rider_laser while a newly bought upgrade clip decodes, then plays the upgrade clip', async () => {
		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();

		// Fire level 2 before warming it: triggers fetch, plays base rider_laser immediately.
		ctx.currentTime = 1;
		expect(audio.fire('blaster', 2)).toBe(true);
		expect(ctx.sources[0]!.buffer!.url).toBe(RIDER_LASER_URLS.rider_laser.ogg);
		expect(fetched).toEqual([
			RIDER_LASER_URLS.rider_laser.ogg,
			RIDER_LASER_URLS.earth_shot_level_2.ogg
		]);

		// Once decoded, the next shot plays level 2 at level 2's gain.
		await settle();
		await settle();
		ctx.currentTime = 2;
		expect(audio.fire('blaster', 2)).toBe(true);
		expect(ctx.sources[1]!.buffer!.url).toBe(RIDER_LASER_URLS.earth_shot_level_2.ogg);
		const env = ctx.sources[1]!.connected[0] as FakeGain;
		expect(env.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(riderLaserGain(undefined, 'earth_shot_level_2'), 9),
			expect.closeTo(2 + RIDER_LASER_SOUND.fadeInS, 9)
		]);
	});

	it('fades earlier tails and caps simultaneous voices during held 10 Hz fire in armour', async () => {
		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm('earth_armour_shot_level_3');
		await settle();
		await settle();

		// Fire 5 shots 100 ms apart (Cyclone armour's 10 Hz cadence).
		for (let i = 0; i < 5; i++) {
			ctx.currentTime = i * 0.1;
			expect(audio.fire('armour', 3)).toBe(true);
		}
		expect(ctx.sources).toHaveLength(5);

		const tailOf = (i: number) =>
			(ctx.sources[i]!.connected[0] as FakeGain).connected[0] as FakeGain;

		// Shot 0 was ducked when shot 1 fired at 0.1 s, then stolen when shot 3 fired at 0.3 s.
		expect(tailOf(0).gain.events[0]).toEqual(['target', 0, 0.1, RIDER_LASER_SOUND.tailFadeTauS]);
		expect(tailOf(0).gain.events[1]).toEqual([
			'target',
			0,
			expect.closeTo(0.3, 9),
			RIDER_LASER_SOUND.stealFadeS / 3
		]);
		expect(ctx.sources[0]!.stops).toEqual([
			expect.closeTo(0.3 + RIDER_LASER_SOUND.stealFadeS * 2, 6)
		]);

		// Shot 1 was ducked at 0.2 s, then stolen when shot 4 fired at 0.4 s.
		expect(tailOf(1).gain.events[0]).toEqual(['target', 0, 0.2, RIDER_LASER_SOUND.tailFadeTauS]);
		expect(ctx.sources[1]!.stops).toEqual([
			expect.closeTo(0.4 + RIDER_LASER_SOUND.stealFadeS * 2, 6)
		]);

		// Shots 2 and 3 are ducked tails still within the 3-voice cap (not stolen).
		expect(ctx.sources[2]!.stops).toEqual([]);
		expect(ctx.sources[3]!.stops).toEqual([]);
		expect(tailOf(2).gain.events).toHaveLength(1);
		expect(tailOf(3).gain.events).toHaveLength(1);

		// Shot 4 (the final shot of the burst) rings out full and unducked.
		expect(tailOf(4).gain.events).toEqual([]);
		expect(ctx.sources[4]!.stops).toEqual([]);

		// Stopping on reset fades remaining voices and never calls stop() twice on stolen ones.
		ctx.currentTime = 0.5;
		audio.stop();
		expect(ctx.sources[0]!.stops).toHaveLength(1);
		expect(ctx.sources[1]!.stops).toHaveLength(1);
		expect(ctx.sources[4]!.stops).toEqual([
			expect.closeTo(0.5 + RIDER_LASER_SOUND.stealFadeS * 2, 6)
		]);
	});

	it('falls back to AAC if Vorbis fails to decode', async () => {
		ctx.refuse = ['.ogg'];
		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm('earth_shot_level_1');
		await settle();
		await settle();
		await settle();
		expect(fetched).toEqual([
			RIDER_LASER_URLS.earth_shot_level_1.ogg,
			RIDER_LASER_URLS.earth_shot_level_1.aac
		]);
		expect(audio.fire('blaster', 1)).toBe(true);
		expect(ctx.sources[0]!.buffer!.url).toBe(RIDER_LASER_URLS.earth_shot_level_1.aac);
	});

	it('does not spam retries when a clip fetch fails', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.stubGlobal('fetch', (url: string) => {
			fetched.push(url);
			return Promise.resolve({ ok: false, status: 500 });
		});
		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm('earth_shot_level_3');
		await settle();
		await settle();
		await settle();
		const countAfterFirstFailure = fetched.length;
		audio.warm('earth_shot_level_3');
		audio.warm('earth_shot_level_3');
		await settle();
		expect(fetched).toHaveLength(countAfterFirstFailure);
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('does not leak synth fallback when silent/suspended, and returns false before decode finishes', () => {
		const noBus = createRiderLaserAudio({ bus: () => null });
		expect(noBus.fire()).toBe(true);

		const audio = createRiderLaserAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		ctx.state = 'suspended';
		expect(audio.fire()).toBe(true);
		expect(ctx.sources).toHaveLength(0);

		ctx.state = 'running';
		// Not yet decoded: caller may play the stand-in chirp.
		expect(audio.fire()).toBe(false);
		expect(ctx.sources).toHaveLength(0);
	});
});
