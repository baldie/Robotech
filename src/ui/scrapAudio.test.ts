import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loops from '../../assets/audio/sfx/loops.json';
import {
	SALVAGE_DONE_TAKES,
	SALVAGE_LOOP_TAKES,
	SCRAP_AUDIO,
	SCRAP_CLIP_NAMES,
	scrapGain
} from '../core/audio/scrap';
import { createScrapAudio, SCRAP_URLS } from './scrapAudio';

class FakeParam {
	value = 0;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.value = v;
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.value = v;
		this.events.push(['ramp', v, t]);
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

class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	started: [number, number | undefined] | null = null;
	stoppedAt: number | null = null;
	onended: ((e?: Event) => void) | null = null;
	start(when = 0, offset?: number) {
		this.started = [when, offset];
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
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { url?: string }) {
		return Promise.resolve({ url: data.url ?? '', duration: 1 });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createScrapAudio (#3465)', () => {
	let ctx: FakeContext;
	let out: FakeNode;
	let outside: FakeNode;
	let fetched: string[];
	let vorbisSupport: string;

	beforeEach(() => {
		ctx = new FakeContext();
		out = new FakeNode();
		outside = new FakeNode();
		fetched = [];
		vorbisSupport = 'probably';
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return vorbisSupport;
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

	const make = () =>
		createScrapAudio({
			bus: () => ({
				ctx: ctx as unknown as AudioContext,
				out: out as unknown as AudioNode,
				outside: outside as unknown as AudioNode
			})
		});

	it('warms all six clips, plays a seamless guarded loop onto bus.out, and alternates loops across holds', async () => {
		const audio = make();
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual(SCRAP_CLIP_NAMES.map((name) => SCRAP_URLS[name].ogg));

		ctx.currentTime = 1;
		audio.step({ working: { x: 1, y: 0, z: 2 } }, 10);
		expect(audio.working).toBe(true);
		expect(ctx.sources).toHaveLength(1);
		const s1 = ctx.sources[0]!;
		const g1 = s1.connected[0] as FakeGain;
		expect(g1.connected).toEqual([out]);
		expect(s1.loop).toBe(true);
		const clip1 =
			s1.buffer!.url === SCRAP_URLS.earth_salvage_loop_1.ogg
				? 'earth_salvage_loop_1'
				: 'earth_salvage_loop_2';
		expect(SALVAGE_LOOP_TAKES).toContain(clip1);
		expect(s1.loopStart).toBe(loops[clip1].start);
		expect(s1.loopEnd).toBe(loops[clip1].end);
		expect(s1.started).toEqual([1, loops[clip1].start]);
		expect(g1.gain.events).toEqual([
			['set', 0, 1],
			[
				'ramp',
				expect.closeTo(scrapGain(clip1, SCRAP_AUDIO.lufs.work), 9),
				1 + SCRAP_AUDIO.workFadeInS
			]
		]);

		// Continuing the hold keeps the same single loop voice alive.
		ctx.currentTime = 1.5;
		audio.step({ working: { x: 1, y: 0, z: 2 } }, 40);
		expect(ctx.sources).toHaveLength(1);

		// Releasing fades out cleanly and stops the loop.
		ctx.currentTime = 2;
		audio.step(undefined, 70);
		expect(audio.working).toBe(false);
		expect(s1.stoppedAt).toBeCloseTo(2 + SCRAP_AUDIO.workFadeOutS + 0.01, 6);
		s1.onended?.();
		expect(s1.disconnected).toBe(true);
		expect(g1.disconnected).toBe(true);

		// Next hold picks the other loop take (no back-to-back repeat).
		ctx.currentTime = 3;
		audio.step({ working: { x: 1, y: 0, z: 2 } }, 10);
		expect(ctx.sources).toHaveLength(2);
		const s2 = ctx.sources[1]!;
		expect(s2.buffer!.url).not.toBe(s1.buffer!.url);
	});

	it('stops the loop and rotates non-repeating clatter takes when parts come free', async () => {
		const audio = make();
		audio.warm();
		await settle();
		await settle();

		ctx.currentTime = 1;
		audio.step({ working: { x: 0, y: 0, z: 0 } }, 1);
		expect(audio.working).toBe(true);

		const doneUrls: string[] = [];
		for (let i = 0; i < 6; i++) {
			ctx.currentTime = 2 + i;
			audio.step({ out: { at: { x: 0, y: 0, z: 0 }, pieces: 4 } }, 10 + i);
			expect(audio.working).toBe(false);
			const voice = ctx.sources.at(-1)!;
			expect(voice.loop).toBe(false);
			const url = voice.buffer!.url;
			if (doneUrls.length) expect(url).not.toBe(doneUrls.at(-1));
			doneUrls.push(url);
		}
		expect(new Set(doneUrls)).toEqual(new Set(SALVAGE_DONE_TAKES.map((n) => SCRAP_URLS[n].ogg)));
	});

	it('groups a burst of arriving scrap pieces into one pickup sound and cuts cleanly on a later burst', async () => {
		const audio = make();
		audio.warm();
		await settle();
		await settle();

		// 4 pieces arriving 60 ms apart share a single bag-catch sound.
		for (const dt of [0, 0.06, 0.12, 0.18]) {
			ctx.currentTime = 5 + dt;
			audio.step({ got: 1 }, 300 + Math.round(dt * 60));
		}
		expect(ctx.sources).toHaveLength(1);
		const first = ctx.sources[0]!;
		expect(first.buffer!.url).toBe(SCRAP_URLS.earth_scrap_pickup.ogg);
		const gain = first.connected[0] as FakeGain;
		expect(gain.gain.value).toBeCloseTo(
			scrapGain('earth_scrap_pickup', SCRAP_AUDIO.lufs.pickup),
			9
		);
		expect(gain.connected).toEqual([out]);

		// A later salvage past pickupGapS plays again and fades out any lingering tail.
		ctx.currentTime = 5 + SCRAP_AUDIO.pickupGapS + 0.05;
		audio.step({ got: 1 }, 400);
		expect(ctx.sources).toHaveLength(2);
		expect(first.stoppedAt).toBeCloseTo(ctx.currentTime + SCRAP_AUDIO.pickupCutS + 0.01, 6);

		// stop() silences active pickup and resets state.
		const second = ctx.sources[1]!;
		ctx.currentTime = 6;
		audio.stop();
		expect(second.stoppedAt).toBeCloseTo(6 + SCRAP_AUDIO.pickupCutS + 0.01, 6);
	});

	it('falls back to AAC on Safari and plays nothing when the context is suspended', async () => {
		vorbisSupport = '';
		const audio = make();
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual(SCRAP_CLIP_NAMES.map((name) => SCRAP_URLS[name].aac));

		ctx.state = 'suspended';
		audio.step(
			{ working: { x: 0, y: 0, z: 0 }, out: { at: { x: 0, y: 0, z: 0 }, pieces: 2 }, got: 1 },
			1
		);
		expect(ctx.sources).toHaveLength(0);
		expect(audio.working).toBe(false);
	});
});
