import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import loops from '../../assets/audio/sfx/loops.json';
import {
	CANISTER_FLY,
	EARTH_CELL_SOUND,
	canisterFlyGain,
	earthCellGain,
	pourVoice
} from '../core/audio/earthCells';
import { isPouring, tankFullChimeDue } from '../core/audio/earthPour';
import type { Ear } from '../core/audio/intruder';
import { beads, bike, canister, rules, standing, STREET } from '../core/earth/pickups.checks';
import { HOLDS } from '../core/hold/hold';
import { STEP_MS } from '../core/loop';
import { hands, use } from '../core/players/hands.checks';
import { stepRun } from '../core/run';
import { CANISTER_FLY_URLS, EARTH_CELL_URLS, createEarthCellAudio } from './earthCellAudio';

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
	setTargetAtTime(v: number, t: number, tau: number) {
		this.value = v;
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
	loop = false;
	loopStart = 0;
	loopEnd = 0;
	playbackRate = new FakeParam();
	startedAt: number | null = null;
	startOffset: number | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(when = 0, offset?: number) {
		this.startedAt = when;
		this.startOffset = offset ?? null;
	}
	stop(when = 0) {
		this.stoppedAt = when;
	}
}

class FakeContext {
	state = 'running';
	currentTime = 0;
	sources: FakeSource[] = [];
	panners: FakePanner[] = [];
	createGain() {
		return new FakeGain();
	}
	createStereoPanner() {
		const p = new FakePanner();
		this.panners.push(p);
		return p;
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

const EAR: Ear = {
	eye: { x: 0, y: 1.7, z: 0 },
	target: { x: 0, y: 1.7, z: 10 },
	up: { x: 0, y: 1, z: 0 }
};

describe('createEarthCellAudio (#3457)', () => {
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

	async function ready() {
		const audio = createEarthCellAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		audio.warm();
		await settle();
		await settle();
		return audio;
	}

	it('warms its seven clips and the whoosh, plays canister pickup and groups rapid droplets into one voice', async () => {
		const audio = await ready();
		expect(fetched).toHaveLength(8);
		expect(fetched).toContain(CANISTER_FLY_URLS.ogg);
		expect(audio.pourReady).toBe(true);

		ctx.currentTime = 1;
		const got = audio.step({ gathered: { cans: 1, beads: 2 } }, 10, EAR);
		expect(got).toEqual({ pickup: true, droplet: true });
		expect(ctx.sources).toHaveLength(2);
		expect(ctx.sources[0]!.buffer!.url).toBe(EARTH_CELL_URLS.earth_canister_pickup.ogg);
		expect(ctx.sources[1]!.buffer!.url).toBe(EARTH_CELL_URLS.earth_droplets.ogg);

		// Another droplet arriving right away stays handled without starting a second voice.
		ctx.currentTime = 1.1;
		const more = audio.step({ gathered: { cans: 0, beads: 1 } }, 16, EAR);
		expect(more).toEqual({ pickup: false, droplet: true });
		expect(ctx.sources).toHaveLength(2);

		// Once the stream gap passes, a new droplet cluster starts a fresh voice.
		ctx.currentTime = 1 + EARTH_CELL_SOUND.dropletGapS + 0.05;
		const fresh = audio.step({ gathered: { cans: 0, beads: 1 } }, 50, EAR);
		expect(fresh).toEqual({ pickup: false, droplet: true });
		expect(ctx.sources).toHaveLength(3);
		expect(ctx.sources[2]!.buffer!.url).toBe(EARTH_CELL_URLS.earth_droplets.ogg);
	});

	it('plays a slice of the whoosh as a canister lifts off, once for several together', async () => {
		const audio = await ready();
		ctx.currentTime = 1;
		audio.step({ lifted: true }, 10, EAR);
		ctx.currentTime = 1 + 1 / 60;
		audio.step({ lifted: true }, 11, EAR);
		expect(ctx.sources).toHaveLength(1);
		const [fly] = ctx.sources;
		const { from, length, rate, fadeInS } = CANISTER_FLY;
		expect(fly!.buffer!.url).toBe(CANISTER_FLY_URLS.ogg);
		expect(fly!.playbackRate.value).toBe(rate);
		expect([fly!.startedAt, fly!.startOffset]).toEqual([1, from]);
		expect(fly!.stoppedAt).toBeCloseTo(1 + length / rate, 9);
		const env = (fly!.connected[0] as FakeGain).gain.events;
		expect(env[0]).toEqual(['set', 0, 1]);
		expect(env[1]).toEqual(['ramp', canisterFlyGain(), 1 + fadeInS]);
		expect(env.at(-1)).toEqual(['ramp', 0, fly!.stoppedAt]);
		ctx.currentTime = 1 + CANISTER_FLY.gapS;
		audio.step({ lifted: true }, 20, EAR);
		expect(ctx.sources).toHaveLength(2);
	});

	it('alternates throw and crack takes without repeating back to back and pans cracks', async () => {
		const audio = await ready();
		ctx.currentTime = 2;

		audio.step({ thrown: true }, 20, EAR);
		audio.step({ thrown: true }, 22, EAR);
		expect(ctx.sources).toHaveLength(2);
		expect(ctx.sources[0]!.buffer!.url).not.toBe(ctx.sources[1]!.buffer!.url);

		audio.step({ cracked: [{ x: 18, y: 1.7, z: 0 }] }, 30, EAR);
		audio.step({ cracked: [{ x: -18, y: 1.7, z: 0 }] }, 32, EAR);
		expect(ctx.sources).toHaveLength(4);
		expect(ctx.sources[2]!.buffer!.url).not.toBe(ctx.sources[3]!.buffer!.url);
		expect(ctx.panners).toHaveLength(2);
		expect(ctx.panners[0]!.pan.value).toBeGreaterThan(0.5);
		expect(ctx.panners[1]!.pan.value).toBeLessThan(-0.5);
	});

	it('loops earth_pour_loop between its guarded loop points, rises in pitch, and fades out cleanly', async () => {
		const audio = await ready();
		expect(audio.pouring).toBe(false);

		ctx.currentTime = 3;
		audio.frame(0.2);
		expect(audio.pouring).toBe(true);
		expect(ctx.sources).toHaveLength(1);
		const [pour] = ctx.sources;
		expect(pour!.buffer!.url).toBe(EARTH_CELL_URLS.earth_pour_loop.ogg);
		expect(pour!.loop).toBe(true);
		expect(pour!.loopStart).toBe(loops.earth_pour_loop.start);
		expect(pour!.loopEnd).toBe(loops.earth_pour_loop.end);
		expect(pour!.startOffset).toBe(loops.earth_pour_loop.start);
		const gain = pour!.connected[0] as FakeGain;
		expect(gain.gain.events[0]).toEqual(['set', 0, 3]);
		expect(gain.gain.events[1]).toEqual([
			'ramp',
			expect.closeTo(earthCellGain('earth_pour_loop', EARTH_CELL_SOUND.lufs.pour), 9),
			expect.closeTo(3 + EARTH_CELL_SOUND.pourFadeInS, 9)
		]);

		// Pitch rises as tank fills.
		ctx.currentTime = 3.2;
		const higher = pourVoice(true, 0.8)!;
		audio.frame(0.8);
		expect(pour!.playbackRate.events.at(-1)).toEqual([
			'target',
			higher.rate,
			expect.closeTo(3.2 + EARTH_CELL_SOUND.pourGlideS, 9)
		]);

		// Letting go fades it out and stops the source.
		ctx.currentTime = 3.5;
		audio.frame(null);
		expect(audio.pouring).toBe(false);
		expect(pour!.stoppedAt).toBeCloseTo(3.5 + EARTH_CELL_SOUND.pourFadeOutS + 0.01, 6);
		pour!.onended!();
		expect(pour!.disconnected).toBe(true);
		expect(gain.disconnected).toBe(true);
	});

	it('falls back gracefully before decode completes and supports AAC when Vorbis is unavailable', async () => {
		vi.stubGlobal(
			'Audio',
			class {
				canPlayType() {
					return '';
				}
			}
		);
		const audio = createEarthCellAudio({
			bus: () => ({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode })
		});
		// Before decode resolves: reports unhandled so caller can fall back to synth.
		expect(audio.step({ gathered: { cans: 1, beads: 1 } }, 1, EAR)).toEqual({
			pickup: false,
			droplet: false
		});
		expect(audio.pourReady).toBe(false);

		await settle();
		await settle();
		expect(fetched).toContain(EARTH_CELL_URLS.earth_canister_pickup.aac);
		expect(audio.pourReady).toBe(true);
		expect(audio.step({ gathered: { cans: 1, beads: 0 } }, 2, EAR)).toEqual({
			pickup: true,
			droplet: false
		});
		expect(ctx.sources[0]!.buffer!.url).toBe(EARTH_CELL_URLS.earth_canister_pickup.aac);
	});

	it('plays pickup, droplets, rising pour loop, throw and crack from real Earth stepRun steps', async () => {
		const audio = await ready();
		const STAND = hands();
		const HOLD = hands({ exitHeld: () => true });

		// 1. Canister pickup + droplet stream arriving on foot.
		let run = beads(
			canister(standing(STREET.x, STREET.z), STREET.x + 1.5, STREET.z),
			STREET.x + 1.2,
			STREET.z,
			3,
			1 / 9
		);
		for (let t = 0; t < 800; t += STEP_MS) {
			ctx.currentTime = t / 1000;
			const step = stepRun(run, STAND, rules);
			run = step.run;
			audio.step(step.cells, Math.round(run.clock / STEP_MS), EAR);
		}
		const urls = () => ctx.sources.map((s) => s.buffer!.url);
		expect(urls().filter((u) => u === CANISTER_FLY_URLS.ogg)).toHaveLength(1);
		expect(urls().indexOf(CANISTER_FLY_URLS.ogg)).toBeLessThan(
			urls().indexOf(EARTH_CELL_URLS.earth_canister_pickup.ogg)
		);
		// Three droplets arriving together play earth_droplets once, never three clicks.
		expect(urls().filter((u) => u === EARTH_CELL_URLS.earth_droplets.ogg)).toHaveLength(1);

		// 2. Pouring beside the Cyclone loops earth_pour_loop with rising pitch and keeps tank-full chime.
		let pourRun = standing(bike.x, bike.z - 0.9, 6, 8.5);
		let sawPouring = false;
		let sawTankFullChime = false;
		let firstRate = 0;
		let lastRate = 0;
		for (let t = 0; t < 1200; t += STEP_MS) {
			ctx.currentTime = 2 + t / 1000;
			const input = t === 0 ? use : t >= HOLDS.press ? HOLD : STAND;
			const step = stepRun(pourRun, input, rules);
			pourRun = step.run;
			const fill = pourRun.tank!.level / pourRun.tank!.max;
			const pouring = isPouring(pourRun, rules, true);
			const voice = pourVoice(pouring, fill);
			audio.frame(pouring ? fill : null);
			if (audio.pouring && voice) {
				if (!sawPouring) firstRate = voice.rate;
				lastRate = voice.rate;
				sawPouring = true;
			}
			if (tankFullChimeDue(step, audio.pourReady)) sawTankFullChime = true;
		}
		expect(sawPouring).toBe(true);
		expect(lastRate).toBeGreaterThan(firstRate);
		expect(audio.pouring).toBe(false);
		expect(sawTankFullChime).toBe(true);
		expect(urls()).toContain(EARTH_CELL_URLS.earth_pour_loop.ogg);

		// 3. Throwing a canister away from the Cyclone plays throw and crack on landing.
		let throwRun = standing(STREET.x, STREET.z, 6, 5);
		const throwEar: Ear = {
			eye: { x: STREET.x, y: 1.7, z: STREET.z },
			target: { x: STREET.x, y: 1.7, z: STREET.z + 10 },
			up: { x: 0, y: 1, z: 0 }
		};
		for (let t = 0; t < 2500; t += STEP_MS) {
			ctx.currentTime = 5 + t / 1000;
			const input = t === 0 ? use : t >= HOLDS.press && t < HOLDS.press + 60 ? HOLD : STAND;
			const step = stepRun(throwRun, input, rules);
			throwRun = step.run;
			audio.step(step.cells, Math.round(throwRun.clock / STEP_MS), throwEar);
		}
		expect(
			urls().some(
				(u) =>
					u === EARTH_CELL_URLS.earth_canister_throw_1.ogg ||
					u === EARTH_CELL_URLS.earth_canister_throw_2.ogg
			)
		).toBe(true);
		expect(
			urls().some(
				(u) =>
					u === EARTH_CELL_URLS.earth_canister_crack_1.ogg ||
					u === EARTH_CELL_URLS.earth_canister_crack_2.ogg
			)
		).toBe(true);
	});
});
