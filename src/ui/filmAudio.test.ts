import { describe, expect, it } from 'vitest';
import { createFilmAudio, filmFiles, FILM_URLS } from './filmAudio';
import {
	BURNER_GAP_MS,
	FILM_CLIP_NAMES,
	FILM_FADE_IN_S,
	FILM_USES,
	FOOTSTEP_OFFSET,
	LANDING_RATE,
	PLAYER_GUN,
	filmGain,
	type FilmClip
} from '../core/audio/film';

class Param {
	value = 0;
	events: [string, number, number][] = [];
	setValueAtTime(v: number, t: number) {
		this.events.push(['set', v, t]);
	}
	linearRampToValueAtTime(v: number, t: number) {
		this.events.push(['ramp', v, t]);
	}
	setTargetAtTime(v: number, t: number) {
		this.events.push(['target', v, t]);
	}
	cancelScheduledValues(t: number) {
		this.events.push(['cancel', 0, t]);
	}
}
class Node {
	connected: unknown[] = [];
	connect(to: unknown) {
		this.connected.push(to);
		return to;
	}
	disconnect() {}
}
class Gain extends Node {
	gain = new Param();
}
class Panner extends Node {
	pan = new Param();
}
class Source extends Node {
	buffer: { clip: FilmClip; duration: number } | null = null;
	playbackRate = new Param();
	started: [number, number] | null = null;
	stoppedAt: number | null = null;
	onended: (() => void) | null = null;
	start(t: number, offset: number) {
		this.started = [t, offset];
	}
	stop(t: number) {
		this.stoppedAt = t;
	}
}
class Context {
	state = 'running';
	currentTime = 0;
	sources: Source[] = [];
	createGain() {
		return new Gain();
	}
	createStereoPanner() {
		return new Panner();
	}
	createBufferSource() {
		const s = new Source();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { clip: FilmClip }) {
		return Promise.resolve({ clip: data.clip, duration: 2 });
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const clipOf = (url: string) =>
	FILM_CLIP_NAMES.find((c) => FILM_URLS[c].ogg === url || FILM_URLS[c].aac === url)!;

function setup({
	footsteps = false,
	ambience = 1 as number | null,
	random = (): number => 0.5
} = {}) {
	const loaded: FilmClip[] = [];
	const clock = { ms: 0 };
	const film = createFilmAudio(
		{
			load: (url) => {
				loaded.push(clipOf(url));
				return Promise.resolve(Object.assign(new ArrayBuffer(8), { clip: clipOf(url) }));
			},
			ogg: true
		},
		{ level: 1, ambience, footsteps, random, now: () => clock.ms }
	);
	const ctx = new Context();
	const master = new Node();
	const far = new Node();
	const attach = async () => {
		film.attach(ctx as unknown as AudioContext, master as never, far as never);
		await settle();
		await settle();
	};
	const played = () => ctx.sources.map((s) => s.buffer!.clip);
	return { film, ctx, master, far, loaded, attach, played, clock };
}

describe('createFilmAudio (#310)', () => {
	it('fetches only the alarm at boot, the rest at the launch press, the footstep only with Guardian', async () => {
		const space = setup();
		expect(space.loaded).toEqual(['sdf1_alarm']);
		await space.attach();
		expect(space.loaded).not.toContain('mech_footstep');
		expect(new Set(space.loaded).size).toBe(FILM_CLIP_NAMES.length - 1);
		const city = setup({ footsteps: true });
		await city.attach();
		expect(city.loaded).toContain('mech_footstep');
	});

	it('fetches the footstep when Guardian arrives mid-run, and a step asked while it loads is not lost for the next (#323)', async () => {
		const run = setup({ ambience: null });
		await run.attach();
		expect(run.loaded).not.toContain('mech_footstep');
		run.film.footfall(0.5, false); // too early: nothing to play, but it asks
		expect(run.played()).toEqual([]);
		await settle();
		await settle();
		expect(run.loaded).toContain('mech_footstep');
		run.film.footfall(0.5, false);
		run.film.wantFootsteps();
		expect(run.played()).toEqual(['mech_footstep']);
		expect(run.loaded.filter((c) => c === 'mech_footstep')).toHaveLength(1);
	});

	it('fades every clip in from silence to its use’s gain: they are cut hard', async () => {
		const { film, ctx, master, attach } = setup();
		await attach();
		ctx.currentTime = 3;
		film.transform();
		const [source] = ctx.sources;
		const env = source!.connected[0] as Gain;
		expect(env.connected).toEqual([master]);
		expect(env.gain.events[0]).toEqual(['set', 0, 3]);
		expect(env.gain.events[1]![0]).toBe('ramp');
		expect(env.gain.events[1]![1]).toBeCloseTo(filmGain('actuator', FILM_USES.transform.lufs), 9);
		expect(env.gain.events[1]![2]).toBeCloseTo(3 + FILM_FADE_IN_S, 9);
		expect(env.gain.events.at(-1)).toEqual(['ramp', 0, 5]);
	});

	it('lights boost with the two afterburner takes in turn, and cuts the roar when boost lets go', async () => {
		const { film, ctx, attach, played } = setup({ ambience: null });
		await attach();
		film.frame(true, 16);
		film.frame(true, 16);
		expect(played()).toEqual(['afterburner']);
		film.frame(false, 16);
		expect(ctx.sources[0]!.stoppedAt).not.toBeNull();
		film.frame(false, BURNER_GAP_MS);
		film.frame(true, 16);
		expect(played()).toEqual(['afterburner', 'afterburner2']);
	});

	it('sounds an alarm asked for while the context is still starting, once it runs', async () => {
		const { film, ctx, attach, played, clock } = setup({ ambience: null });
		await attach();
		ctx.state = 'suspended';
		film.alarm();
		expect(played()).toEqual([]);
		ctx.state = 'running';
		clock.ms = 200;
		film.frame(false, 16);
		// Always twice running: the second starts the moment the first ends.
		expect(played()).toEqual(['sdf1_alarm', 'sdf1_alarm']);
		expect(ctx.sources[0]!.started![1]).toBeCloseTo(0.2, 9);
		film.frame(false, 16);
		expect(played()).toHaveLength(2);
	});

	it('sounds an alarm asked for before the launch press made the context, if it comes soon', async () => {
		const early = setup({ ambience: null });
		early.film.alarm();
		await early.attach();
		early.film.frame(false, 16);
		expect(early.played()).toEqual(['sdf1_alarm', 'sdf1_alarm']);
		const stale = setup({ ambience: null });
		stale.film.alarm();
		stale.clock.ms = 5000;
		await stale.attach();
		stale.film.frame(false, 16);
		expect(stale.played()).toEqual([]);
	});

	it('plays the alarm twice back to back, the second where the first ends (#390)', async () => {
		const { film, ctx, attach, played } = setup({ ambience: null });
		await attach();
		film.alarm();
		expect(played()).toEqual(['sdf1_alarm', 'sdf1_alarm']);
		const [first, second] = ctx.sources;
		const end = first!.started![0]! + first!.buffer!.duration;
		expect(second!.started![0]).toBeCloseTo(end, 6);
	});

	it('tears the breach with a big explosion and the double alarm (#390)', async () => {
		const { film, attach, played } = setup({ ambience: null });
		await attach();
		film.breachTorn();
		expect(played()[0]).toMatch(/^big_explosion/);
		expect(played().slice(1)).toEqual(['sdf1_alarm', 'sdf1_alarm']);
	});

	it('plays a footfall from the foot’s landing, at its strength, and a landing slower', async () => {
		const { film, ctx, attach } = setup({ footsteps: true, ambience: null });
		await attach();
		film.footfall(0.5, false);
		film.footfall(1, true);
		const [step, land] = ctx.sources;
		expect(step!.started![1]).toBe(FOOTSTEP_OFFSET);
		expect(step!.playbackRate.value).toBe(1);
		expect(land!.playbackRate.value).toBe(LANDING_RATE);
		const gain = (s: Source) => (s.connected[0] as Gain).gain.events[1]![1];
		expect(gain(step!)).toBeCloseTo(gain(land!) / 2, 9);
	});

	it('fires the battle’s distant shots through the ambience’s low-pass, panned', async () => {
		const { film, ctx, far, attach } = setup({ random: () => 0.9 });
		await attach();
		for (let i = 0; i < 400; i++) film.frame(false, 50);
		expect(ctx.sources.length).toBeGreaterThan(0);
		const panner = (ctx.sources[0]!.connected[0] as Gain).connected[0] as Panner;
		expect(panner.pan.value).not.toBe(0);
		expect(panner.connected).toEqual([far]);
	});

	it('fires nothing distant with the ambience off', async () => {
		const { film, ctx, attach } = setup({ ambience: null });
		await attach();
		for (let i = 0; i < 400; i++) film.frame(false, 50);
		expect(ctx.sources).toHaveLength(0);
	});

	it('keeps the kill seam playable, and counts each use', async () => {
		const { film, attach, played } = setup({ ambience: null });
		await attach();
		film.kill();
		film.kill();
		expect(played()).toEqual(['big_explosion', 'big_explosion2']);
	});

	it('pops a small quick explosion for a missile burst, one for bursts close together (#221)', async () => {
		const { film, ctx, attach, played } = setup({ ambience: null });
		await attach();
		film.missileBurst();
		film.missileBurst();
		expect(played()).toEqual(['big_explosion']);
		ctx.currentTime = 0.2;
		film.missileBurst();
		expect(played()).toEqual(['big_explosion', 'big_explosion2']);
		// Sped up: small, quick.
		for (const source of ctx.sources) expect(source.playbackRate.value).toBeGreaterThan(1.3);
	});

	describe('the gun pod held (#220)', () => {
		it('starts its fire at once, on the trigger, from the first round of gunfire', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.gun(true);
			expect(played()).toEqual(['gunfire']);
			expect(ctx.sources[0]!.started).toEqual([0, PLAYER_GUN.takes[0].from]);
		});

		it('chains take into take, overlapping, for as long as it is held', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			for (let t = 0; t <= 3; t += 1 / 60) {
				ctx.currentTime = t;
				film.gun(true);
			}
			expect(played()).toEqual(['gunfire', 'machine_gun_fire', 'gunfire']);
			const [first, second] = ctx.sources;
			const length = PLAYER_GUN.takes[0].to - PLAYER_GUN.takes[0].from;
			expect(second!.started![0]).toBeCloseTo(length - PLAYER_GUN.overlapS);
			expect(second!.started![1]).toBe(PLAYER_GUN.takes[1].from);
			expect(first!.stoppedAt).toBeNull();
		});

		it('falls away fast when let go, a scheduled take with it', async () => {
			const { film, ctx, attach } = setup({ ambience: null });
			await attach();
			ctx.currentTime = 0;
			film.gun(true);
			ctx.currentTime = 0.95;
			film.gun(true);
			expect(ctx.sources).toHaveLength(2);
			film.gun(false);
			for (const source of ctx.sources) {
				expect(source.stoppedAt).toBeCloseTo(0.95 + PLAYER_GUN.releaseS * 2);
			}
			// Held again: a fresh burst, now.
			ctx.currentTime = 2;
			film.gun(true);
			expect(ctx.sources[2]!.started![0]).toBe(2);
		});
	});

	describe('the city foes (#482)', () => {
		const play = (gain: number, kind: 'gun' | 'actuator' = 'gun') => ({
			kind,
			clip: (kind === 'gun' ? 'machine_gun' : 'actuator') as FilmClip,
			gain,
			pan: 0.3,
			rate: 1,
			offset: kind === 'gun' ? 0.2 : 0,
			...(kind === 'gun' ? { duration: 0.75 } : {})
		});

		it('plays a burst at the foe: its take, its gain and its side', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.foes([play(0.1)], false);
			expect(played()).toEqual(['machine_gun']);
			expect(ctx.sources[0]!.started).toEqual([0, 0.2]);
		});

		it('caps the voices: a louder burst lets the quietest go, a quieter one is dropped', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.foes([play(0.1), play(0.2), play(0.3)], false);
			expect(played()).toHaveLength(3);
			film.foes([play(0.05)], false);
			expect(played()).toHaveLength(3);
			film.foes([play(0.4)], false);
			expect(played()).toHaveLength(4);
			expect(ctx.sources[0]!.stoppedAt).not.toBeNull();
			expect(ctx.sources[1]!.stoppedAt).toBeNull();
			// A low-power device holds fewer.
			const low = setup({ ambience: null });
			await low.attach();
			low.film.foes([play(0.1), play(0.2), play(0.3)], true);
			expect(low.ctx.sources.filter((s) => s.stoppedAt === null)).toHaveLength(2);
		});

		it('counts the actuator apart from the guns', async () => {
			const { film, attach, played } = setup({ ambience: null });
			await attach();
			film.foes([play(0.3), play(0.3), play(0.3), play(0.01, 'actuator')], false);
			expect(played()).toContain('actuator');
		});
	});

	it('lets everything still sounding fall away on a restart', async () => {
		const { film, ctx, attach } = setup({ ambience: null });
		await attach();
		film.alarm();
		film.stop();
		expect(ctx.sources[0]!.stoppedAt).not.toBeNull();
	});

	it('names both codecs of all ten for the audio check', () => {
		expect(Object.keys(filmFiles())).toHaveLength(20);
	});
});
