import { describe, expect, it, vi } from 'vitest';
import { BARRIER_HIT_GAP_S, BARRIER_MAX_DIST } from '../core/audio/barrier';
import { BLIP, CHIME, SHIELD_HIT_GAP_S, shieldHitGain } from '../core/audio/shield';
import { damageWarningGain } from '../core/audio/damageWarning';
import { emptyMissilesGain } from '../core/audio/emptyMissiles';
import { suitButtonGain } from '../core/audio/suitButton';
import { overheatGain } from '../core/audio/overheat';
import { MIA_HUSH_TAU } from '../core/audio/miaHush';
import { chainSfx, createShieldAudio, type ShieldAudioDeps, type ShieldProbe } from './shieldAudio';

class FakeParam {
	value = 0;
	target: number | null = null;
	tau: number | null = null;
	events: [number, number][] = [];
	setTargetAtTime(target: number, ...rest: [number?, number?]) {
		this.target = target;
		this.tau = rest[1] ?? null;
	}
	setValueAtTime(value: number, when: number) {
		this.events.push([value, when]);
	}
	linearRampToValueAtTime(value: number, when: number) {
		this.events.push([value, when]);
	}
	exponentialRampToValueAtTime(value: number, when: number) {
		this.events.push([value, when]);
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
	buffer: unknown = null;
	started: number | null = null;
	stopped: number | null = null;
	onended: (() => void) | null = null;
	start(when: number) {
		this.started = when;
	}
	stop(when?: number) {
		this.stopped = when ?? 0;
	}
}
class FakeOscillator extends FakeNode {
	type = 'sine';
	frequency = new FakeParam();
	started: number | null = null;
	stopped: number | null = null;
	onended: (() => void) | null = null;
	start(when: number) {
		this.started = when;
	}
	stop(when: number) {
		this.stopped = when;
	}
}
class FakeContext {
	oscillators: FakeOscillator[] = [];
	createOscillator() {
		const o = new FakeOscillator();
		this.oscillators.push(o);
		return o;
	}
	state = 'suspended';
	currentTime = 0;
	destination = new FakeNode();
	gains: FakeGain[] = [];
	sources: FakeSource[] = [];
	refuse: string[] = [];
	createGain() {
		const g = new FakeGain();
		this.gains.push(g);
		return g;
	}
	createBufferSource() {
		const s = new FakeSource();
		this.sources.push(s);
		return s;
	}
	decodeAudioData(data: { url?: string }) {
		return this.refuse.some((tag) => data.url?.includes(tag))
			? Promise.reject(new Error('cannot decode'))
			: Promise.resolve({ data, duration: 1 });
	}
	resume() {
		this.state = 'running';
		return Promise.resolve();
	}
	suspend() {
		this.state = 'suspended';
		return Promise.resolve();
	}
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(overrides: Partial<ShieldAudioDeps> = {}, refuse: string[] = []) {
	const loaded: string[] = [];
	const made: FakeContext[] = [];
	const doc = Object.assign(new EventTarget(), { hidden: false });
	const deps: ShieldAudioDeps = {
		createContext: () => {
			const c = new FakeContext();
			c.refuse = refuse;
			made.push(c);
			return c as unknown as AudioContext;
		},
		load: (url) => {
			loaded.push(url);
			return Promise.resolve(Object.assign(new ArrayBuffer(8), { url }));
		},
		ogg: true,
		doc,
		...overrides
	};
	const audio = createShieldAudio(true, deps);
	return { audio, loaded, made, doc, ctx: () => made[0]! };
}

/** The voices the hits started: each source plays into its own gain. */
const voices = (c: FakeContext) =>
	c.sources.map((s) => ({ source: s, gain: s.connected[0] as FakeGain }));

describe('the damage warning (#1269)', () => {
	/** The warning's voices: sources playing David's file. */
	const warnings = (c: FakeContext) =>
		voices(c).filter((v) =>
			(v.source.buffer as { data: { url: string } }).data.url.includes('veritech_damage_warning')
		);

	it('makes nothing before the launch press', () => {
		const { audio, made } = setup();
		audio.warn();
		expect(made).toHaveLength(0);
	});

	it("plays David's veritech_damage_warning once, at its level, through the master: no loop, no synth", async () => {
		const { audio, ctx, loaded } = setup();
		expect(loaded.some((url) => url.includes('veritech_damage_warning'))).toBe(true);
		audio.resume();
		await settle();
		audio.warn();
		const [voice, more] = warnings(ctx());
		expect(more).toBeUndefined();
		expect(voice!.gain.gain.value).toBeCloseTo(damageWarningGain(), 9);
		expect(voice!.gain.connected).toContain(ctx().gains[0]!);
		expect((voice!.source as unknown as { loop?: boolean }).loop).toBeFalsy();
		expect(ctx().oscillators).toHaveLength(0);
		voice!.source.onended!();
		expect(voice!.source.disconnected && voice!.gain.disconnected).toBe(true);
	});

	it('stays quiet while muted, or before the file has decoded', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		audio.warn();
		expect(warnings(ctx())).toHaveLength(0);
		await settle();
		audio.setMuted(true);
		audio.warn();
		expect(warnings(ctx())).toHaveLength(0);
	});

	it('keeps one warning voice: a second asked for while one sounds is dropped (#1173)', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.warn();
		ctx().currentTime = 0.5;
		audio.warn();
		expect(warnings(ctx())).toHaveLength(1);
		// Once the clip is over (the fake decodes to 1 s), the next one plays.
		ctx().currentTime = 1.01;
		audio.warn();
		expect(warnings(ctx())).toHaveLength(2);
	});
});

describe('the protoculture chime (#361)', () => {
	it('makes nothing before the launch press, and nothing while muted', () => {
		const { audio, made } = setup();
		audio.chime();
		expect(made).toHaveLength(0);
		audio.resume();
		audio.setMuted(true);
		audio.chime();
		expect(made[0]!.oscillators).toHaveLength(0);
	});

	it('rings two soft sine notes through the master, synthesised: no file', () => {
		const { audio, ctx, loaded } = setup();
		audio.resume();
		const before = loaded.length;
		audio.chime();
		expect(loaded).toHaveLength(before);
		const tones = ctx().oscillators;
		expect(tones.map((t) => t.frequency.value)).toEqual([...CHIME.notes]);
		expect(tones.every((t) => t.type === 'sine' && t.stopped! < 1)).toBe(true);
		const voice = tones[0]!.connected[0] as FakeGain;
		expect(voice.connected).toContain(ctx().gains[0]!);
		expect(Math.max(...voice.gain.events.map(([v]) => v))).toBeCloseTo(CHIME.gain);
		tones[0]!.onended!();
		expect(tones[0]!.disconnected && voice.disconnected).toBe(true);
	});
});

describe('the shield hit sound (#190)', () => {
	it('makes nothing with ?shield=off', () => {
		const load = vi.fn();
		const createContext = vi.fn();
		const audio = createShieldAudio(false, {
			load,
			createContext,
			ogg: true,
			doc: Object.assign(new EventTarget(), { hidden: false })
		});
		audio.resume();
		audio.hit(1);
		expect(load).not.toHaveBeenCalled();
		expect(createContext).not.toHaveBeenCalled();
	});

	it('loads the Vorbis file, or AAC where the browser has no Vorbis', () => {
		expect(setup({ ogg: true }).loaded).toEqual([
			expect.stringContaining('shield_hit'),
			expect.stringContaining('radar_blip'),
			expect.stringContaining('gun_barrel_overheat'),
			expect.stringContaining('earth_gun_overheat'),
			expect.stringContaining('trigger_pulled_but_not_cooled'),
			expect.stringContaining('empty_missiles'),
			expect.stringContaining('suit_button'),
			expect.stringContaining('veritech_damage_warning')
		]);
		expect(setup({ ogg: true }).loaded[0]).toMatch(/\.ogg/);
		expect(setup({ ogg: false }).loaded[0]).toMatch(/\.m4a/);
	});

	it('makes no context before the launch press, and plays nothing', () => {
		const { audio, made } = setup();
		audio.hit(1);
		expect(made).toHaveLength(0);
	});

	it('plays a hit once the sound is decoded, at the strength’s gain, into the master', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.hit(1);
		ctx().currentTime = 1;
		audio.hit(0.4);
		const [a, b] = voices(ctx());
		expect(a!.source.started).toBe(0);
		expect(a!.gain.gain.value).toBeCloseTo(shieldHitGain(1), 9);
		expect(b!.gain.gain.value).toBeCloseTo(shieldHitGain(0.4), 9);
		const master = ctx().gains[0]!;
		expect(a!.gain.connected).toContain(master);
		// Past the fader that dips under the Regis (#4164).
		const under = master.connected[0] as FakeGain;
		expect(under.connected).toContain(ctx().destination);
		audio.duck(0.25);
		expect([under.gain.target, master.gain.value]).toEqual([0.25, 1]);
		audio.duck(1);
		expect(under.gain.target).toBe(1);
	});

	it('cuts the hit still sounding when the next starts: a scrape does not pile up', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.hit(1);
		ctx().currentTime = 0.25;
		audio.hit(1);
		const [a, b] = voices(ctx());
		expect(a!.gain.gain.target).toBe(0);
		expect(b!.gain.gain.target).toBeNull();
		a!.source.onended!();
		expect(a!.source.disconnected && a!.gain.disconnected).toBe(true);
	});

	it('drops a hit on the heels of the last: rapid fire does not stack (#720)', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.hit(1);
		ctx().currentTime = 1 / 60;
		audio.hit(1);
		ctx().currentTime = SHIELD_HIT_GAP_S / 2;
		audio.hit(1);
		expect(voices(ctx())).toHaveLength(1);
		ctx().currentTime = SHIELD_HIT_GAP_S;
		audio.hit(1);
		expect(voices(ctx())).toHaveLength(2);
		expect(voices(ctx())[0]!.gain.gain.target).toBe(0);
	});

	it('cuts a sounding hit on restart, so its tail does not play over the deck (#232 review)', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.hit(1);
		audio.stop();
		const [a] = voices(ctx());
		expect(a!.gain.gain.target).toBe(0);
		// Nothing sounding: a stop before any hit, or a second one, is harmless.
		expect(() => audio.stop()).not.toThrow();
	});

	it('cuts a sounding damage warning on restart and clears its cooldown so a new run can warn again (#3792)', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.warn();
		audio.stop();
		const [first] = voices(ctx());
		expect(first!.gain.gain.target).toBe(0);
		expect(first!.source.stopped).not.toBeNull();
		// Inside the old clip's duration (fake decodes to 1 s), a new run's warning still sounds.
		ctx().currentTime = 0.5;
		audio.warn();
		expect(voices(ctx())).toHaveLength(2);
		expect(voices(ctx())[1]!.gain.gain.target).toBeNull();
	});

	it('cuts other sounding one-shots on restart (#3792)', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.overheat();
		audio.blip();
		audio.stop();
		const all = voices(ctx());
		expect(all).toHaveLength(2);
		for (const v of all) {
			expect(v.gain.gain.target).toBe(0);
			expect(v.source.stopped).not.toBeNull();
		}
	});

	it('drops a hit that comes before the sound has decoded', () => {
		const { audio, ctx } = setup();
		audio.resume();
		audio.hit(1);
		expect(ctx().sources).toHaveLength(0);
	});

	it('mutes and unmutes with the rest of the sound', async () => {
		const { audio, ctx } = setup();
		audio.setMuted(true);
		audio.resume();
		await settle();
		expect(ctx().gains[0]!.gain.value).toBe(0);
		audio.setMuted(false);
		expect(ctx().gains[0]!.gain.target).toBe(1);
		audio.setMuted(true);
		expect(ctx().gains[0]!.gain.target).toBe(0);
	});

	it('starts a hit at no gain while muted: an idle master may not have glided down (#246 review)', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.setMuted(true);
		audio.hit(1);
		audio.setMuted(false);
		ctx().currentTime = 1;
		audio.hit(1);
		const [muted, open] = voices(ctx());
		expect(muted!.gain.gain.value).toBe(0);
		expect(open!.gain.gain.value).toBeCloseTo(shieldHitGain(1), 9);
	});

	it('suspends with a hidden tab', () => {
		const { audio, ctx, doc } = setup();
		audio.resume();
		expect(ctx().state).toBe('running');
		doc.hidden = true;
		doc.dispatchEvent(new Event('visibilitychange'));
		expect(ctx().state).toBe('suspended');
	});

	it('tries the other codec once if the first will not decode', async () => {
		const { audio, ctx, loaded } = setup({}, ['.ogg']);
		audio.resume();
		await settle();
		await settle();
		expect(loaded.at(-1)).toMatch(/\.m4a/);
		audio.hit(1);
		expect(ctx().sources).toHaveLength(1);
	});

	it('flies on in silence if the browser refuses a context', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio } = setup({
			createContext: () => {
				throw new Error('no audio');
			}
		});
		expect(() => {
			audio.resume();
			audio.resume();
			audio.hit(1);
		}).not.toThrow();
		expect(warn).toHaveBeenCalledTimes(1);
		warn.mockRestore();
	});
});

describe('the shield probe for the audio check (#241)', () => {
	function probed(overrides: Partial<ShieldAudioDeps> = {}, refuse: string[] = []) {
		let probe: ShieldProbe | undefined;
		const s = setup({ expose: (p) => (probe = p), ...overrides }, refuse);
		return { ...s, probe: () => probe! };
	}

	it('lists both codecs of the hit, for the check to decode', () => {
		const { probe } = probed();
		expect(Object.keys(probe().files).sort()).toEqual([
			'earth_gun_overheat.m4a',
			'earth_gun_overheat.ogg',
			'empty_missiles.m4a',
			'empty_missiles.ogg',
			'gun_barrel_overheat.m4a',
			'gun_barrel_overheat.ogg',
			'radar_blip.m4a',
			'radar_blip.ogg',
			'shield_hit.m4a',
			'shield_hit.ogg',
			'suit_button.m4a',
			'suit_button.ogg',
			'trigger_pulled_but_not_cooled.m4a',
			'trigger_pulled_but_not_cooled.ogg',
			'veritech_damage_warning.m4a',
			'veritech_damage_warning.ogg'
		]);
		expect(probe().files['shield_hit.ogg']).toMatch(/\.ogg/);
		expect(probe().files['shield_hit.m4a']).toMatch(/\.m4a/);
	});

	it("reports 'none' before the launch press, then the context's state", () => {
		const { audio, probe } = probed();
		expect(probe().state()).toBe('none');
		expect(probe().level()).toBeNull();
		audio.resume();
		expect(probe().state()).toBe('running');
	});

	it("reports 'refused' when the browser will not make a context", () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { audio, probe } = probed({
			createContext: () => {
				throw new Error('no audio');
			}
		});
		audio.resume();
		expect(probe().state()).toBe('refused');
		warn.mockRestore();
	});

	it('names the codec once the hit has decoded, the fallback if it took that', async () => {
		const first = probed();
		expect(first.probe().codec()).toBeNull();
		first.audio.resume();
		await settle();
		expect(first.probe().codec()).toBe('ogg');

		const fallback = probed({}, ['.ogg']);
		fallback.audio.resume();
		await settle();
		await settle();
		expect(fallback.probe().codec()).toBe('aac');
	});

	it('counts the hits that played, not the ones dropped before the decode', async () => {
		const { audio, ctx, probe } = probed();
		audio.resume();
		audio.hit(1); // dropped: not decoded yet
		await settle();
		audio.hit(1);
		audio.hit(0); // no strength, no sound
		audio.hit(0.5); // dropped: on the heels of the last (#720)
		ctx().currentTime = 1;
		audio.hit(0.5);
		expect(probe().hits()).toBe(2);
	});

	it('reads the master gain, which the mute takes to 0', async () => {
		const { audio, probe, ctx } = probed();
		expect(probe().gain()).toBeNull();
		audio.resume();
		await settle();
		expect(probe().gain()).toBe(1);
		audio.setMuted(true);
		// The fake param only records its target; a real one glides there.
		ctx().gains[0]!.gain.value = ctx().gains[0]!.gain.target!;
		expect(probe().gain()).toBe(0);
	});
});

describe('chainSfx', () => {
	it('resumes and mutes every sound it holds, in order', () => {
		const calls: string[] = [];
		const sfx = (name: string) => ({
			resume: () => calls.push(name + ' resume'),
			setMuted: (m: boolean) => calls.push(`${name} ${m ? 'mute' : 'unmute'}`)
		});
		const both = chainSfx(sfx('engine'), sfx('shield'));
		both.resume();
		both.setMuted(true);
		expect(calls).toEqual(['engine resume', 'shield resume', 'engine mute', 'shield mute']);
	});
});

describe('the protoculture radar blip (#415)', () => {
	it('makes nothing before the launch press, before it decodes, or while muted', async () => {
		const { audio, made } = setup();
		audio.blip();
		expect(made).toHaveLength(0);
		audio.resume();
		audio.blip();
		expect(made[0]!.sources).toHaveLength(0);
		await settle();
		audio.setMuted(true);
		audio.blip();
		expect(made[0]!.sources).toHaveLength(0);
	});

	it("plays David's radar_blip once, at its level, through the master", async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.blip();
		const [voice] = voices(ctx());
		expect((voice!.source.buffer as { data: { url: string } }).data.url).toMatch(/radar_blip/);
		expect(voice!.gain.gain.value).toBe(BLIP.gain);
		expect(voice!.gain.connected).toContain(ctx().gains[0]!);
		voice!.source.onended!();
		expect(voice!.source.disconnected && voice!.gain.disconnected).toBe(true);
	});

	it('falls back to the other codec when the first will not decode', async () => {
		const { audio, ctx } = setup({}, ['radar_blip.ogg']);
		audio.resume();
		await settle();
		await settle();
		audio.blip();
		const [voice] = voices(ctx());
		expect((voice!.source.buffer as { data: { url: string } }).data.url).toMatch(
			/radar_blip.*m4a|m4a/
		);
	});
});

describe("the gun's overheat sounds (#799, #3451)", () => {
	it("plays David's overheat, Earth overheat and dry click once each, at their levels, through the master", async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.overheat();
		audio.earthOverheat();
		audio.dry();
		const [hot, earthHot, dry] = voices(ctx());
		expect((hot!.source.buffer as { data: { url: string } }).data.url).toMatch(
			/gun_barrel_overheat/
		);
		expect((earthHot!.source.buffer as { data: { url: string } }).data.url).toMatch(
			/earth_gun_overheat/
		);
		expect((dry!.source.buffer as { data: { url: string } }).data.url).toMatch(
			/trigger_pulled_but_not_cooled/
		);
		expect(hot!.gain.gain.value).toBeCloseTo(overheatGain('gun_barrel_overheat'), 9);
		expect(earthHot!.gain.gain.value).toBeCloseTo(overheatGain('earth_gun_overheat'), 9);
		expect(dry!.gain.gain.value).toBeCloseTo(overheatGain('trigger_pulled_but_not_cooled'), 9);
		expect(hot!.gain.connected).toContain(ctx().gains[0]!);
		expect(earthHot!.gain.connected).toContain(ctx().gains[0]!);
	});

	it('falls back to the other codec for earth_gun_overheat when the first will not decode', async () => {
		const { audio, ctx } = setup({}, ['earth_gun_overheat.ogg']);
		audio.resume();
		await settle();
		await settle();
		audio.earthOverheat();
		const [voice] = voices(ctx());
		expect((voice!.source.buffer as { data: { url: string } }).data.url).toMatch(
			/earth_gun_overheat.*m4a|m4a/
		);
	});

	it('makes nothing before the press, while muted, or while hushed', async () => {
		const { audio, made, ctx } = setup();
		audio.overheat();
		audio.earthOverheat();
		expect(made).toHaveLength(0);
		audio.resume();
		await settle();
		audio.setMuted(true);
		audio.overheat();
		audio.earthOverheat();
		audio.dry();
		audio.setMuted(false);
		audio.hush(true);
		audio.overheat();
		audio.earthOverheat();
		audio.dry();
		expect(ctx().sources).toHaveLength(0);
	});
});

describe('the out-of-missiles click (#989)', () => {
	it("plays David's empty_missiles once, at its level, through the master", async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.emptyMissiles();
		const [voice, more] = voices(ctx());
		expect(more).toBeUndefined();
		expect((voice!.source.buffer as { data: { url: string } }).data.url).toMatch(/empty_missiles/);
		expect(voice!.gain.gain.value).toBeCloseTo(emptyMissilesGain(), 9);
		expect(voice!.gain.connected).toContain(ctx().gains[0]!);
	});

	it('makes nothing before the press, while muted, or while hushed', async () => {
		const { audio, made, ctx } = setup();
		audio.emptyMissiles();
		expect(made).toHaveLength(0);
		audio.resume();
		await settle();
		audio.setMuted(true);
		audio.emptyMissiles();
		audio.setMuted(false);
		audio.hush(true);
		audio.emptyMissiles();
		expect(ctx().sources).toHaveLength(0);
	});
});

describe('the suit radar button (#1158)', () => {
	it("plays David's suit_button once, at its level, through the master", async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.suitButton();
		const [voice, more] = voices(ctx());
		expect(more).toBeUndefined();
		expect((voice!.source.buffer as { data: { url: string } }).data.url).toMatch(/suit_button/);
		expect(voice!.gain.gain.value).toBeCloseTo(suitButtonGain(), 9);
		expect(voice!.gain.connected).toContain(ctx().gains[0]!);
	});

	it('makes nothing before the press, while muted, or while hushed', async () => {
		const { audio, made, ctx } = setup();
		audio.suitButton();
		expect(made).toHaveLength(0);
		audio.resume();
		await settle();
		audio.setMuted(true);
		audio.suitButton();
		audio.setMuted(false);
		audio.hush(true);
		audio.suitButton();
		expect(ctx().sources).toHaveLength(0);
	});
});

describe('the MIA hush (#637)', () => {
	it('glides the master to nothing in about 150 ms, and back, under the mute', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		const master = ctx().gains[0]!;
		audio.hush(true);
		expect(master.gain.target).toBe(0);
		expect(master.gain.tau).toBeCloseTo(MIA_HUSH_TAU);
		audio.hush(false);
		expect(master.gain.target).toBe(1);
		audio.setMuted(true);
		audio.hush(true);
		audio.hush(false);
		expect(master.gain.target).toBe(0);
	});

	it('holds a hush given before the context exists', async () => {
		const { audio, ctx } = setup();
		audio.hush(true);
		audio.resume();
		await settle();
		expect(ctx().gains[0]!.gain.value).toBe(0);
	});

	it('starts no blip, sting, chime or warning while hushed, and a hit at no gain', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.hush(true);
		audio.blip();
		audio.sting();
		audio.chime();
		audio.warn();
		expect(ctx().oscillators).toHaveLength(0);
		expect(ctx().sources).toHaveLength(0);
		audio.hit(1);
		expect(voices(ctx())[0]!.gain.gain.value).toBe(0);
	});
});

describe('pinpoint barrier crackle (#2141)', () => {
	it('synthesises a discharge pulse, rate-limits to one voice per burst, and cleans up on end', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		const c = ctx();
		c.currentTime = 1;
		audio.barrierHit(600);
		expect(c.oscillators.length).toBeGreaterThan(0);
		const firstCount = c.oscillators.length;
		// Within BARRIER_HIT_GAP_S: dropped.
		c.currentTime = 1 + BARRIER_HIT_GAP_S * 0.5;
		audio.barrierHit(600);
		expect(c.oscillators).toHaveLength(firstCount);
		// Past BARRIER_HIT_GAP_S: sounds again.
		c.currentTime = 1 + BARRIER_HIT_GAP_S + 0.1;
		audio.barrierHit(600);
		expect(c.oscillators.length).toBe(firstCount * 2);
		// Out of range: silent.
		c.currentTime = 10;
		audio.barrierHit(BARRIER_MAX_DIST + 100);
		expect(c.oscillators.length).toBe(firstCount * 2);
		// Disconnected when the last-stopping oscillator ends.
		const lastOsc = c.oscillators.slice(0, firstCount).find((o) => o.onended !== null);
		expect(lastOsc).toBeDefined();
		lastOsc!.onended!();
		expect(c.oscillators.slice(0, firstCount).every((o) => o.disconnected)).toBe(true);
	});

	it('is silent when muted or hushed', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		const c = ctx();
		audio.setMuted(true);
		audio.barrierHit(500);
		expect(c.oscillators).toHaveLength(0);
		audio.setMuted(false);
		audio.hush(true);
		audio.barrierHit(500);
		expect(c.oscillators).toHaveLength(0);
	});
});

describe('the world covered (#3304)', () => {
	it('starts nothing and is at no gain, from before the press, until it lifts', async () => {
		const { audio, ctx } = setup();
		audio.cover(true);
		audio.resume();
		await settle();
		audio.dry();
		expect(ctx().sources).toHaveLength(0);
		expect(ctx().gains[0]!.gain.value).toBe(0);
		audio.cover(false);
		audio.dry();
		expect(ctx().sources).toHaveLength(1);
	});
});

describe('distance-scaled alert sting (#3692)', () => {
	it('scales sting gain by distance and starts nothing when silent', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		const c = ctx();
		audio.sting(0);
		expect(c.oscillators).toHaveLength(0);
		audio.sting(1);
		const fullOscs = c.oscillators.length;
		expect(fullOscs).toBeGreaterThan(0);
		const fullPeak = Math.max(...c.gains.flatMap((g) => g.gain.events.map((e) => e[0])));
		const beforeScaled = c.gains.length;
		audio.sting(0.3);
		const scaledPeak = Math.max(
			...c.gains.slice(beforeScaled).flatMap((g) => g.gain.events.map((e) => e[0]))
		);
		expect(scaledPeak).toBeCloseTo(fullPeak * 0.3, 4);
	});

	it('dies away under its peak however faint it starts', async () => {
		const { audio, ctx } = setup();
		audio.resume();
		await settle();
		audio.sting(0.002);
		const voices = ctx().gains.filter((g) => g.gain.events.length === 3);
		expect(voices).toHaveLength(5);
		for (const { gain } of voices) expect(gain.events[2]![0]).toBeLessThan(gain.events[1]![0]);
	});
});
