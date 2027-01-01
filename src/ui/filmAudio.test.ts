import { describe, expect, it } from 'vitest';
import { createFilmAudio, filmFiles, FILM_URLS } from './filmAudio';
import {
	BURNER_GAP_MS,
	FILM_CLIP_NAMES,
	FILM_FADE_IN_S,
	FILM_USES,
	FOOTSTEP_OFFSET,
	HEARD_NEAR,
	LANDING_RATE,
	NEW_SFX,
	PLAYER_GUN,
	PREVIOUS_GUN_TAKES,
	PREVIOUS_SFX,
	clipStart,
	pickFilmSet,
	filmGain,
	setClips,
	type FilmClip,
	type FilmSet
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
	random = (): number => 0.5,
	set = undefined as FilmSet | undefined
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
		{ level: 1, ambience, footsteps, random, now: () => clock.ms, ...(set ? { set } : {}) }
	);
	const ctx = new Context();
	const master = new Node();
	const far = new Node();
	/** The master itself, past the outside bus (#993): where the pilot's own sounds land. */
	const room = new Node();
	const attach = async () => {
		film.attach(
			ctx as unknown as AudioContext,
			master as never,
			far as never,
			undefined,
			room as never
		);
		await settle();
		await settle();
	};
	const played = () => ctx.sources.map((s) => s.buffer!.clip);
	return { film, ctx, master, far, room, loaded, attach, played, clock };
}

describe('createFilmAudio (#310)', () => {
	it('fetches only the alarm at boot, the rest at the launch press, the footstep only with Guardian', async () => {
		const space = setup();
		expect(space.loaded).toEqual(['sdf1_alarm']);
		await space.attach();
		expect(space.loaded).not.toContain('mech_footstep_clean');
		// Only the clips this set plays (#728): never the film's footstep it replaced.
		expect(new Set(space.loaded)).toEqual(
			new Set(setClips(NEW_SFX).filter((c) => c !== 'mech_footstep_clean'))
		);
		const city = setup({ footsteps: true });
		await city.attach();
		expect(city.loaded).toContain('mech_footstep_clean');
		expect(city.loaded).not.toContain('mech_footstep');
	});

	it('with ?newsfx=off fetches the previous sounds and none of David’s cleaner set (#728)', async () => {
		const old = setup({ footsteps: true, set: PREVIOUS_SFX });
		await old.attach();
		expect(new Set(old.loaded)).toEqual(new Set(setClips(PREVIOUS_SFX)));
		expect(old.loaded).toContain('mech_footstep');
		expect(old.loaded).not.toContain('explosion');
		old.film.footfall(1, false);
		expect(old.played()).toEqual(['mech_footstep']);
		expect(old.ctx.sources[0]!.started![1]).toBe(FOOTSTEP_OFFSET);
	});

	it('has a footstep asked for before the press in by then, so the first is heard (#4500)', async () => {
		const run = setup({ ambience: null });
		run.film.wantFootsteps('mech_footstep');
		expect(run.loaded).toContain('mech_footstep');
		await run.attach();
		run.film.foes(
			[{ kind: 'step', clip: 'mech_footstep', gain: 0.5, rate: 1, pan: 0, from: 0 } as never],
			false
		);
		expect(run.played()).toEqual(['mech_footstep']);
		expect(run.loaded.filter((c) => c === 'mech_footstep')).toHaveLength(1);
	});

	it('fetches the footstep when Guardian arrives mid-run, and a step asked while it loads is not lost for the next (#323)', async () => {
		const run = setup({ ambience: null });
		await run.attach();
		expect(run.loaded).not.toContain('mech_footstep_clean');
		run.film.footfall(0.5, false); // too early: nothing to play, but it asks
		expect(run.played()).toEqual([]);
		await settle();
		await settle();
		expect(run.loaded).toContain('mech_footstep_clean');
		run.film.footfall(0.5, false);
		run.film.wantFootsteps();
		expect(run.played()).toEqual(['mech_footstep_clean']);
		expect(run.loaded.filter((c) => c === 'mech_footstep_clean')).toHaveLength(1);
	});

	it('plays the Cyclone’s change no longer than its parts move, and one at a time (#3298)', async () => {
		const { film, ctx, attach } = setup();
		await attach();
		ctx.currentTime = 3;
		film.fold(750, 750);
		expect(ctx.sources).toHaveLength(1);
		const [whole] = ctx.sources;
		const lasts = (s: Source) => (s.connected[0] as Gain).gain.events.at(-1)!;
		expect(lasts(whole!)).toEqual(['ramp', 0, expect.closeTo(3.75, 6)]);
		expect(whole!.started![1]).toBeCloseTo(clipStart('veritech_transform'), 6);
		// All of what is loud in it, only quicker.
		expect(whole!.playbackRate.value).toBeGreaterThan(1.8);
		expect(whole!.playbackRate.value).toBeLessThan(2.2);
		// Turned round part way: the first dies away, and the second is its last stretch, at the same pitch.
		ctx.currentTime = 3.25;
		film.fold(250, 750);
		expect(whole!.stoppedAt).toBeGreaterThan(3.25);
		expect(whole!.stoppedAt).toBeLessThan(3.4);
		const back = ctx.sources[1]!;
		expect(lasts(back)).toEqual(['ramp', 0, expect.closeTo(3.5, 6)]);
		expect(back.playbackRate.value).toBe(whole!.playbackRate.value);
		// Handing off to Earth's own recording (#3447) fades the fold out cleanly.
		ctx.currentTime = 3.3;
		film.stopFold();
		expect(back.stoppedAt).toBeGreaterThan(3.3);
		expect(back.stoppedAt).toBeLessThan(3.45);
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
		expect(env.gain.events[1]![1]).toBeCloseTo(
			filmGain('veritech_transform', FILM_USES.transform.lufs),
			9
		);
		expect(env.gain.events[1]![2]).toBeCloseTo(3 + FILM_FADE_IN_S, 9);
		// From its first sound (#728) to the end of the (2 s) buffer.
		expect(ctx.sources[0]!.started).toEqual([3, clipStart('veritech_transform')]);
		const end = env.gain.events.at(-1)!;
		expect(end[0]).toBe('ramp');
		expect(end[1]).toBe(0);
		expect(end[2]).toBeCloseTo(3 + 2 - clipStart('veritech_transform'), 9);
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

	it('tears the breach with an explosion (taking turns with extra_explosion) and the double alarm (#390, #3743)', async () => {
		const { film, attach, played } = setup({ ambience: null });
		await attach();
		film.breachTorn();
		film.breachTorn();
		expect(played()).toEqual([
			'explosion',
			'sdf1_alarm',
			'sdf1_alarm',
			'extra_explosion',
			'sdf1_alarm',
			'sdf1_alarm'
		]);
	});

	it('alternates carBlast between explosion and extra_explosion, matched to loudness (#479, #3743)', async () => {
		const { film, ctx, attach, played } = setup({ ambience: null });
		await attach();
		film.carBlast(0.8, -0.3);
		film.carBlast(0.8, 0.3);
		expect(played()).toEqual(['explosion', 'extra_explosion']);
		expect(ctx.sources[1]!.started).toEqual([0, 0]);
		const env = ctx.sources[1]!.connected[0] as Gain;
		expect(env.gain.events[1]![1]).toBeCloseTo(
			filmGain('extra_explosion', FILM_USES.carBlast.lufs) * 0.8,
			9
		);
	});

	it('plays a footfall from the foot’s landing, at its strength, and a landing slower', async () => {
		const { film, ctx, attach } = setup({ footsteps: true, ambience: null });
		await attach();
		film.footfall(0.5, false);
		film.footfall(1, true);
		const [step, land] = ctx.sources;
		expect(step!.buffer!.clip).toBe('mech_footstep_clean');
		expect(step!.started![1]).toBe(clipStart('mech_footstep_clean'));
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

	it('holds distant battle fire silent while battleOn is false and resumes when true (#4395)', async () => {
		const { film, ctx, attach } = setup({ random: () => 0.9 });
		await attach();
		for (let i = 0; i < 400; i++) film.frame(false, 50, false);
		expect(ctx.sources).toHaveLength(0);
		for (let i = 0; i < 400; i++) film.frame(false, 50, true);
		expect(ctx.sources.length).toBeGreaterThan(0);
	});

	it('keeps the kill seam playable, takes turns with extra_explosion (#3743), and counts each use', async () => {
		const { film, attach, played } = setup({ ambience: null });
		await attach();
		film.kill();
		film.kill();
		film.kill();
		expect(played()).toEqual(['explosion', 'extra_explosion', 'explosion']);
		expect(film.plays().kill).toBe(3);
		const old = setup({ ambience: null, set: PREVIOUS_SFX });
		await old.attach();
		old.film.kill();
		old.film.kill();
		old.film.kill();
		expect(old.played()).toEqual(['big_explosion', 'big_explosion2', 'extra_explosion']);
	});

	it('pops a small quick explosion for a missile burst, alternating with extra_explosion, one for bursts close together (#221, #3743)', async () => {
		const { film, ctx, attach, played } = setup({ ambience: null });
		await attach();
		film.missileBurst();
		film.missileBurst();
		expect(played()).toEqual(['explosion']);
		ctx.currentTime = 0.2;
		film.missileBurst();
		expect(played()).toEqual(['explosion', 'extra_explosion']);
		for (const source of ctx.sources) expect(source.playbackRate.value).toBeGreaterThan(1.3);
	});

	it('with ?newsfx=off, the film’s explosions and extra_explosion take missile bursts in turn', async () => {
		const { film, ctx, attach, played } = setup({ ambience: null, set: PREVIOUS_SFX });
		await attach();
		film.missileBurst();
		film.missileBurst();
		expect(played()).toEqual(['big_explosion']);
		ctx.currentTime = 0.2;
		film.missileBurst();
		ctx.currentTime = 0.4;
		film.missileBurst();
		expect(played()).toEqual(['big_explosion', 'big_explosion2', 'extra_explosion']);
		// Sped up: small, quick.
		for (const source of ctx.sources) expect(source.playbackRate.value).toBeGreaterThan(1.3);
	});

	describe('the gun pod held (#220)', () => {
		it('starts its fire at once, on the trigger, from the first round of David’s gunfire (#728)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.gun(true);
			expect(played()).toEqual(['veritech_gunfire']);
			expect(ctx.sources[0]!.started).toEqual([0, PLAYER_GUN.takes[0]!.from]);
		});

		it('chains the one take into itself, overlapping, for as long as it is held (#728)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			const take = PLAYER_GUN.takes[0]!;
			const length = take.to - take.from;
			for (let t = 0; t <= length + 1; t += 1 / 60) {
				ctx.currentTime = t;
				film.gun(true);
			}
			expect(played()).toEqual(['veritech_gunfire', 'veritech_gunfire']);
			const [first, second] = ctx.sources;
			expect(second!.started![0]).toBeCloseTo(length - PLAYER_GUN.overlapS);
			expect(second!.started![1]).toBe(take.from);
			expect(first!.stoppedAt).toBeNull();
		});

		it('with ?newsfx=off, chains the film’s takes in turn', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null, set: PREVIOUS_SFX });
			await attach();
			for (let t = 0; t <= 3; t += 1 / 60) {
				ctx.currentTime = t;
				film.gun(true);
			}
			expect(played()).toEqual(['gunfire', 'machine_gun_fire', 'gunfire']);
			const [, second] = ctx.sources;
			const length = PREVIOUS_GUN_TAKES[0]!.to - PREVIOUS_GUN_TAKES[0]!.from;
			expect(second!.started![0]).toBeCloseTo(length - PLAYER_GUN.overlapS);
			expect(second!.started![1]).toBe(PREVIOUS_GUN_TAKES[1]!.from);
		});

		it('falls away fast when let go, a scheduled take with it', async () => {
			const { film, ctx, attach } = setup({ ambience: null, set: PREVIOUS_SFX });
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

		it('fetches the film’s footstep for a pod’s step heard on foot, then plays it (#960)', async () => {
			const { film, attach, played, loaded } = setup({ ambience: null, footsteps: true });
			await attach();
			expect(loaded).not.toContain('mech_footstep');
			const step = {
				kind: 'step' as const,
				clip: 'mech_footstep' as FilmClip,
				gain: 0.8,
				pan: 0,
				rate: 0.75,
				offset: 0.28,
				lowpass: 900
			};
			film.foes([step], false); // asks for it while it loads
			await settle();
			await settle();
			expect(loaded.filter((c) => c === 'mech_footstep')).toHaveLength(1);
			film.foes([step], false);
			expect(played()).toEqual(['mech_footstep']);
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

	it('names both codecs of every clip for the audio check', () => {
		expect(Object.keys(filmFiles())).toHaveLength(2 * FILM_CLIP_NAMES.length);
		expect(filmFiles()).toHaveProperty('veritech_gunfire.m4a');
	});

	describe('the events David’s set gives a first sound (#728)', () => {
		it('takes off, and gets out, from each clip’s first sound', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.takeoff();
			film.exit();
			expect(played()).toEqual(['mech_takeoff', 'exiting_veritech']);
			expect(ctx.sources[0]!.started).toEqual([0, clipStart('mech_takeoff')]);
			expect(film.plays().takeoff).toBe(1);
			expect(film.plays().exit).toBe(1);
		});

		it('hops on the two jumps in turn, each from its first sound (#742)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.hop();
			film.hop();
			film.hop();
			expect(played()).toEqual(['mech_jump_1', 'mech_jump_2', 'mech_jump_1']);
			expect(ctx.sources[0]!.started).toEqual([0, clipStart('mech_jump_1')]);
			expect(film.plays().hop).toBe(3);
		});

		it('blows a building up with its own explosion and extra_explosion in turn, by distance and side (#3743)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.buildingBlast(0.5, -0.4);
			film.buildingBlast(0, 0);
			film.buildingBlast(0.5, 0.2);
			expect(played()).toEqual(['building_explosion', 'extra_explosion']);
			const env = ctx.sources[0]!.connected[0] as Gain;
			expect(env.gain.events[1]![1]).toBeCloseTo(
				filmGain('building_explosion', FILM_USES.buildingBlast.lufs) * 0.5,
				9
			);
			expect((env.connected[0] as Panner).pan.value).toBe(-0.4);
			const secondEnv = ctx.sources[1]!.connected[0] as Gain;
			expect(secondEnv.gain.events[1]![1]).toBeCloseTo(
				filmGain('extra_explosion', FILM_USES.buildingBlast.lufs) * 0.5,
				9
			);
		});

		it('brings a blast back off the hull as the take that played, dulled, on its side, and the blast itself is as it was (#3129, #3743)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			class Filter extends Node {
				type = '';
				frequency = new Param();
				Q = new Param();
			}
			Object.assign(ctx, { createBiquadFilter: () => new Filter() });
			film.kill();
			film.hullEcho({ of: 'kill', level: 0.5, pan: -0.4, cutoffHz: 440, rate: 0.85 });
			film.hullEcho({ of: 'buildingBlast', level: 1, pan: 0, cutoffHz: 700, rate: 0.85 });
			film.kill();
			film.hullEcho({ of: 'kill', level: 0.5, pan: 0.3, cutoffHz: 500, rate: 0.85 });
			expect(played()).toEqual([
				'explosion',
				'explosion',
				'building_explosion',
				'extra_explosion',
				'extra_explosion'
			]);
			expect(film.plays()).toMatchObject({ kill: 2, hullEcho: 3, buildingBlast: 0 });
			const filter = ctx.sources[1]!.connected[0] as Filter;
			expect([filter.type, filter.frequency.value]).toEqual(['lowpass', 440]);
			const env = filter.connected[0] as Gain;
			const peak = (g: Gain) => g.gain.events[1]![1];
			expect(peak(env)).toBeCloseTo(filmGain('explosion', FILM_USES.hullEcho.lufs) * 0.5, 9);
			expect((env.connected[0] as Panner).pan.value).toBe(-0.4);
			// Neither kill goes through the filter, and both land at kill loudness.
			expect(peak(ctx.sources[0]!.connected[0] as Gain)).toBeCloseTo(
				filmGain('explosion', FILM_USES.kill.lufs),
				9
			);
			expect(peak(ctx.sources[3]!.connected[0] as Gain)).toBeCloseTo(
				filmGain('extra_explosion', FILM_USES.kill.lufs),
				9
			);
			const secondEchoEnv = (ctx.sources[4]!.connected[0] as Filter).connected[0] as Gain;
			expect(peak(secondEchoEnv)).toBeCloseTo(
				filmGain('extra_explosion', FILM_USES.hullEcho.lufs) * 0.5,
				9
			);
		});

		it('clicks Minmei’s disc into the boombox once, by its distance and side, and not with ?newsfx=off (#881)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.discInsert(0.5, 0.3);
			film.discInsert(0, 0);
			expect(played()).toEqual(['boombox_disc_insert']);
			// From its first sample: the click is at the very top of the file.
			expect(ctx.sources[0]!.started).toEqual([0, 0]);
			const env = ctx.sources[0]!.connected[0] as Gain;
			expect(env.gain.events[1]![1]).toBeCloseTo(
				filmGain('boombox_disc_insert', FILM_USES.discInsert.lufs) * 0.5,
				9
			);
			expect((env.connected[0] as Panner).pan.value).toBe(0.3);
			expect(film.plays().discInsert).toBe(1);
			const off = setup({ ambience: null, set: PREVIOUS_SFX });
			await off.attach();
			off.film.discInsert(1, 0);
			expect(off.played()).toEqual([]);
		});

		it('plays what the pilot sets off by hand onto the master, never through the walls (#993)', async () => {
			const { film, ctx, attach, master, room } = setup({ ambience: null });
			await attach();
			const lands = () => {
				const env = ctx.sources.at(-1)!.connected[0] as Gain;
				const next = env.connected[0];
				return next instanceof Panner ? next.connected[0] : next;
			};
			// The disc at the boombox, the lift on the pilot's floor, climbing out: where the pilot stands.
			film.discInsert(1, 0.3);
			expect(lands()).toBe(room);
			film.liftChime(1, 0);
			expect(lands()).toBe(room);
			film.exit();
			expect(lands()).toBe(room);
			expect([...HEARD_NEAR].sort()).toEqual(['discInsert', 'exit', 'liftChime']);
			// The world beyond the walls stays on the outside bus: a raid shutter in the hold, a car going up.
			film.shutterSlam(1, 0);
			expect(lands()).toBe(master);
			film.carBlast(1, 0);
			expect(lands()).toBe(master);
			film.transform();
			expect(lands()).toBe(master);
		});

		it('slams a raid shutter with David’s airlock close, by the hole’s distance and side (#850 C)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.shutterSlam(0.6, 0.25);
			film.shutterSlam(0, 0);
			expect(played()).toEqual(['airlock_close']);
			// Played from its first sample: the trim that lands the clang is in the file as shipped.
			expect(ctx.sources[0]!.started).toEqual([0, 0]);
			const env = ctx.sources[0]!.connected[0] as Gain;
			expect(env.gain.events[1]![1]).toBeCloseTo(
				filmGain('airlock_close', FILM_USES.shutterSlam.lufs) * 0.6,
				9
			);
			expect((env.connected[0] as Panner).pan.value).toBe(0.25);
			expect(film.plays().shutterSlam).toBe(1);
			// ?newsfx=off: silent, as before the card.
			const off = setup({ ambience: null, set: PREVIOUS_SFX });
			await off.attach();
			off.film.shutterSlam(1, 0);
			expect(off.played()).toEqual([]);
		});

		it('sounds the intruder alert at the ear, at its level, and none with the clip off (#1007)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.alert();
			expect(played()).toEqual(['intruder_alerted']);
			expect(ctx.sources[0]!.started).toEqual([0, clipStart('intruder_alerted')]);
			const env = ctx.sources[0]!.connected[0] as Gain;
			expect(env.gain.events[1]![1]).toBeCloseTo(
				filmGain('intruder_alerted', FILM_USES.alert.lufs),
				9
			);
			expect(film.plays().alert).toBe(1);
			for (const set of [PREVIOUS_SFX, pickFilmSet('?alertsfx=off')]) {
				const off = setup({ ambience: null, set });
				await off.attach();
				off.film.alert();
				expect(off.played()).toEqual([]);
			}
		});

		it('scales and pans an alert when given distance and side, skipping silence (#3692)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.alert(0, 0);
			expect(played()).toEqual([]);
			film.alert(0.35, 0.5);
			expect(played()).toEqual(['intruder_alerted']);
			const env = ctx.sources[0]!.connected[0] as Gain;
			expect(env.gain.events[1]![1]).toBeCloseTo(
				filmGain('intruder_alerted', FILM_USES.alert.lufs) * 0.35,
				9
			);
			expect((env.connected[0] as Panner).pan.value).toBe(0.5);
			// A new alert while the previous one is still sounding fades the earlier voice out.
			film.alert(0.8, -0.4);
			expect(played()).toEqual(['intruder_alerted', 'intruder_alerted']);
			expect(ctx.sources[0]!.stoppedAt).not.toBeNull();
		});

		it('rings the lift’s arrival chime by its doors’ distance and side (#867)', async () => {
			const { film, ctx, attach, played } = setup({ ambience: null });
			await attach();
			film.liftChime(0.5, 0.3);
			film.liftChime(0, 0);
			expect(played()).toEqual(['elevator_has_arrived']);
			expect(ctx.sources[0]!.started).toEqual([0, 0]);
			const env = ctx.sources[0]!.connected[0] as Gain;
			expect(env.gain.events[1]![1]).toBeCloseTo(
				filmGain('elevator_has_arrived', FILM_USES.liftChime.lufs) * 0.5,
				9
			);
			expect((env.connected[0] as Panner).pan.value).toBe(0.3);
			expect(film.plays().liftChime).toBe(1);
			// ?newsfx=off: no chime.
			const off = setup({ ambience: null, set: PREVIOUS_SFX });
			await off.attach();
			off.film.liftChime(1, 0);
			expect(off.played()).toEqual([]);
		});

		it('with ?newsfx=off: no takeoff, no exit, and a building’s fall is the car’s explosion', async () => {
			const { film, attach, played } = setup({ ambience: null, set: PREVIOUS_SFX });
			await attach();
			film.takeoff();
			film.exit();
			expect(played()).toEqual([]);
			film.buildingBlast(1, 0);
			film.transform();
			expect(played()).toEqual(['big_explosion', 'actuator']);
		});

		it('stops the first jump before the second sound its file runs on into', async () => {
			const { film, ctx, attach } = setup({ ambience: null });
			await attach();
			film.foes(
				[
					{
						kind: 'jump',
						clip: 'mech_jump_1',
						gain: 0.1,
						pan: 0,
						rate: 1,
						offset: clipStart('mech_jump_1'),
						duration: 1.82
					}
				],
				false
			);
			expect(ctx.sources[0]!.buffer!.clip).toBe('mech_jump_1');
			expect(film.plays().foeJump).toBe(1);
		});
	});
});
