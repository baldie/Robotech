import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARMOUR_CHANGE_SOUND, armourChangeGain } from '../core/audio/armourChange';
import { ARMOUR_CHANGE_URLS, createArmourChangeAudio } from './armourChangeAudio';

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

class FakeSource extends FakeNode {
	buffer: { url: string; duration: number } | null = null;
	startedAt: number | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(when = 0) {
		this.startedAt = when;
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
		return Promise.resolve({ url: data.url ?? '', duration: 1.1 });
	}
}

const OGGS = Object.values(ARMOUR_CHANGE_URLS).map((u) => u.ogg);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createArmourChangeAudio (#3447)', () => {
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

	it.each([
		['up', 'earth_armour_on'],
		['down', 'earth_armour_off']
	] as const)(
		'changing %s plays %s whole onto out (never outside) with click-free fades',
		async (way, clip) => {
			const audio = createArmourChangeAudio({
				bus: () => ({
					ctx: ctx as unknown as AudioContext,
					out: out as unknown as AudioNode,
					outside: outside as unknown as AudioNode
				})
			});
			audio.warm();
			await settle();
			await settle();
			expect(fetched).toEqual(OGGS);

			ctx.currentTime = 2;
			expect(audio.play(way)).toBe(true);
			expect(ctx.sources).toHaveLength(1);
			const [source] = ctx.sources;
			expect(source!.buffer!.url).toBe(ARMOUR_CHANGE_URLS[clip].ogg);
			expect(source!.startedAt).toBe(2);
			const env = source!.connected[0] as FakeGain;
			expect(env.connected).toEqual([out]);
			expect(env.gain.events[0]).toEqual(['set', 0, 2]);
			expect(env.gain.events[1]).toEqual([
				'ramp',
				expect.closeTo(armourChangeGain(clip), 9),
				expect.closeTo(2 + ARMOUR_CHANGE_SOUND.fadeInS, 9)
			]);
			expect(env.gain.events.at(-1)).toEqual(['ramp', 0, expect.closeTo(3.1, 6)]);

			source!.onended!();
			expect(source!.disconnected).toBe(true);
			expect(env.disconnected).toBe(true);
		}
	);

	it('turning back mid-change fades out the first sound and starts the other', async () => {
		const audio = createArmourChangeAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();

		ctx.currentTime = 1;
		expect(audio.play('down')).toBe(true);
		const [down] = ctx.sources;
		expect(down!.stoppedAt).toBeNull();

		ctx.currentTime = 1.3;
		expect(audio.play('up')).toBe(true);
		expect(down!.stoppedAt).toBeCloseTo(1.3 + ARMOUR_CHANGE_SOUND.fadeOutS * 2, 6);
		expect(ctx.sources).toHaveLength(2);
		expect(ctx.sources[1]!.buffer!.url).toBe(ARMOUR_CHANGE_URLS.earth_armour_on.ogg);
		expect(ctx.sources[1]!.stoppedAt).toBeNull();
	});

	it('falls back cleanly before decode, while suspended, or without a bus', () => {
		const noBus = createArmourChangeAudio({ bus: () => null });
		expect(noBus.play('down')).toBe(false);

		const audio = createArmourChangeAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		// Buffer not decoded yet.
		expect(audio.play('down')).toBe(false);
		expect(fetched).toEqual(OGGS);

		ctx.state = 'suspended';
		expect(audio.play('down')).toBe(false);
	});

	it('falls back to AAC when Vorbis is unavailable', async () => {
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return '';
				}
			}
		);
		const audio = createArmourChangeAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		expect(fetched).toEqual(Object.values(ARMOUR_CHANGE_URLS).map((u) => u.aac));
		expect(audio.play('down')).toBe(true);
		expect(ctx.sources[0]!.buffer!.url).toBe(ARMOUR_CHANGE_URLS.earth_armour_off.aac);
	});

	it('stops an active voice on restart', async () => {
		const audio = createArmourChangeAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		ctx.currentTime = 4;
		audio.play('down');
		ctx.currentTime = 4.2;
		audio.stop();
		expect(ctx.sources[0]!.stoppedAt).toBeCloseTo(4.2 + ARMOUR_CHANGE_SOUND.fadeOutS * 2, 6);
	});
});
