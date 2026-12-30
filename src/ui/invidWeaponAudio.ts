// David's own sounds for every Earth Invid shot (`invid_laser_1`) and its
// charge-up warning (`earth_invid_laser_powering_up`, #3747). Played on the
// engine's unmuffled master bus (`bus.out`), so indoor walls never hide a
// Soldier or an Enforcer beaming through a house, while Sound mute, hidden-tab
// suspend, world cover and MIA hush cover them.
//
// core/audio/invidWeapons sets the size ladder, timing alignment, falloff and
// burst tail shaping; this fetches, decodes, schedules aligned warnings with
// live spatial tracking, cuts warnings cleanly on cancel (#3586), and caps
// overlapping shots with smooth tail fades.
import laserOgg from '../../assets/audio/sfx/invid_laser_1.ogg?url';
import laserAac from '../../assets/audio/sfx/invid_laser_1.m4a?url';
import chargeOgg from '../../assets/audio/sfx/earth_invid_laser_powering_up.ogg?url';
import chargeAac from '../../assets/audio/sfx/earth_invid_laser_powering_up.m4a?url';
import { admitVoice } from '../core/audio/foes';
import type { Ear } from '../core/audio/intruder';
import {
	INVID_WEAPON_SOUND,
	chargeCue,
	chargeGainAt,
	shotCue,
	weaponPan,
	type InvidWeaponClip
} from '../core/audio/invidWeapons';
import {
	invidWeaponAt,
	type InvidWeaponCharge,
	type InvidWeaponEvent,
	type InvidWeaponFire,
	type InvidWeaponKind
} from '../core/earth/invidWeaponEvents';
import type { Scout } from '../core/earth/scout';
import { length, sub, type Vec3 } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const INVID_WEAPON_URLS: Readonly<
	Record<InvidWeaponClip, { readonly ogg: string; readonly aac: string }>
> = {
	invid_laser_1: { ogg: laserOgg, aac: laserAac },
	earth_invid_laser_powering_up: { ogg: chargeOgg, aac: chargeAac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = INVID_WEAPON_URLS;

/** Smoothing time constant for live pan and distance updates on active charges (s). */
const FOLLOW_TAU = 0.05;
/** Brief handoff fade when a still-ringing charge meets its shot (s). */
const HANDOFF_FADE_S = 0.025;

export interface InvidWeaponAudio {
	/** Fetches both clips once the bus exists, ahead of the first armed Invid shot on Earth. */
	warm(): void;
	/** Handles one step's `invidWeapons` events (charges, cancels and shots). */
	step(events: readonly InvidWeaponEvent[], ear: Ear | null): void;
	/** Updates live pan and distance gain on active warnings and flushes late-decoded ones. */
	frame(scouts: readonly Scout[], ear: Ear | null): void;
	/** Fades out every active warning and shot (reset, pause, victory, end run). */
	stop(): void;
}

interface ChargeVoice {
	readonly key: string;
	readonly id: number;
	readonly weapon: InvidWeaponKind;
	at: Vec3;
	readonly startAt: number;
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly level: GainNode;
	readonly pan: StereoPannerNode | null;
	gain: number;
}

interface ShotVoice {
	readonly key: string;
	readonly weapon: InvidWeaponKind;
	readonly burst: boolean;
	readonly gain: number;
	readonly source: AudioBufferSourceNode;
	readonly env: GainNode;
	readonly pan: StereoPannerNode | null;
}

interface PendingCharge {
	readonly event: InvidWeaponCharge;
	readonly queuedAt: number;
}

export function createInvidWeaponAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{
		lowPower = false,
		random = Math.random
	}: { readonly lowPower?: boolean; readonly random?: () => number } = {}
): InvidWeaponAudio {
	const tier = lowPower ? 'lowPower' : 'desktop';
	const chargeCap = INVID_WEAPON_SOUND.voices.charge[tier];
	const shotCap = INVID_WEAPON_SOUND.voices.shot[tier];
	const burstCap = INVID_WEAPON_SOUND.voices.burst[tier];

	const buffers = new Map<InvidWeaponClip, AudioBuffer>();
	const charges = new Map<string, ChargeVoice>();
	const pendingCharges = new Map<string, PendingCharge>();
	const shots: ShotVoice[] = [];
	let made: AudioContext | null = null;
	let lastEar: Ear | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		charges.clear();
		pendingCharges.clear();
		shots.length = 0;
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(INVID_WEAPON_URLS) as InvidWeaponClip[]) {
			const u = INVID_WEAPON_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made !== ctx) return;
					buffers.set(clip, buffer);
					if (clip === 'earth_invid_laser_powering_up') flushPending(lastEar);
				})
				.catch((error: unknown) =>
					console.warn(`Earth Invid weapon sound ${clip} unavailable:`, error)
				);
		}
	}

	function stopSource(source: AudioBufferSourceNode, when: number) {
		try {
			source.stop(when);
		} catch {
			// Already ended before cancel/evict ran (WebKit/Safari safety).
		}
	}

	function fadeOutNode(
		ctx: AudioContext,
		source: AudioBufferSourceNode,
		env: GainNode,
		fadeS: number
	) {
		const t = ctx.currentTime;
		const param = env.gain;
		param.cancelScheduledValues(t);
		param.setValueAtTime(param.value, t);
		param.linearRampToValueAtTime(0, t + fadeS);
		stopSource(source, t + fadeS + 0.01);
	}

	function cancelChargeVoice(ctx: AudioContext, voice: ChargeVoice, fadeS: number) {
		const t = ctx.currentTime;
		if (t < voice.startAt) {
			// Has not begun sounding yet: silence immediately so it never fires a late blip.
			voice.env.gain.cancelScheduledValues(t);
			voice.env.gain.setValueAtTime(0, t);
			stopSource(voice.source, t);
		} else {
			fadeOutNode(ctx, voice.source, voice.env, fadeS);
		}
	}

	function cutCharge(key: string, ctx: AudioContext | null, fadeS: number) {
		pendingCharges.delete(key);
		const voice = charges.get(key);
		if (!voice) return;
		charges.delete(key);
		if (ctx) cancelChargeVoice(ctx, voice, fadeS);
	}

	function evictShot(ctx: AudioContext, voice: ShotVoice, fadeS: number) {
		const idx = shots.indexOf(voice);
		if (idx >= 0) shots.splice(idx, 1);
		fadeOutNode(ctx, voice.source, voice.env, fadeS);
	}

	function startCharge(
		ctx: AudioContext,
		out: AudioNode,
		event: InvidWeaponCharge,
		buffer: AudioBuffer,
		ear: Ear | null,
		lateS = 0
	) {
		const remainingMs = event.chargeMs - lateS * 1000;
		if (remainingMs <= 40) return;
		const cue = chargeCue({ ...event, chargeMs: remainingMs }, ear, buffer.duration);
		if (!cue || cue.playS <= 0.02) return;

		// Voice cap across simultaneous charge warnings: drop the quietest if this one is louder.
		const active = [...charges.values()];
		const slot = admitVoice(
			active.map((v) => v.gain),
			cue.gain,
			chargeCap
		);
		if (slot === null) return;
		if (slot >= 0) {
			const victim = active[slot]!;
			charges.delete(victim.key);
			cancelChargeVoice(ctx, victim, INVID_WEAPON_SOUND.cancelFadeS);
		}

		const t = ctx.currentTime;
		const startAt = t + cue.delayS;
		const endAt = startAt + cue.playS;
		const fadeIn = Math.min(INVID_WEAPON_SOUND.chargeFadeInS, cue.playS * 0.25);
		const fadeOut = Math.min(INVID_WEAPON_SOUND.chargeFadeOutS, cue.playS * 0.25);

		const source = ctx.createBufferSource();
		source.buffer = buffer;
		if (source.playbackRate) source.playbackRate.value = cue.rate;

		const env = ctx.createGain();
		env.gain.value = 0;
		env.gain.setValueAtTime(0, t);
		if (startAt > t) env.gain.setValueAtTime(0, startAt);
		env.gain.linearRampToValueAtTime(1, startAt + fadeIn);
		env.gain.setValueAtTime(1, Math.max(startAt + fadeIn, endAt - fadeOut));
		env.gain.linearRampToValueAtTime(0, endAt);

		const level = ctx.createGain();
		level.gain.value = cue.gain;

		const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
		if (pan) pan.pan.value = cue.pan;

		source.connect(env);
		env.connect(level);
		(pan ? level.connect(pan) : level).connect(out);

		const voice: ChargeVoice = {
			key: event.key,
			id: event.id,
			weapon: event.weapon,
			at: event.at,
			startAt,
			source,
			env,
			level,
			pan,
			gain: cue.gain
		};
		charges.set(event.key, voice);
		source.onended = () => {
			source.disconnect();
			env.disconnect();
			level.disconnect();
			pan?.disconnect();
			if (charges.get(event.key) === voice) charges.delete(event.key);
		};
		source.start(startAt, cue.offsetS);
	}

	function flushPending(ear: Ear | null) {
		if (!pendingCharges.size) return;
		const bus = engine.bus();
		if (!bus || bus.ctx !== made || bus.ctx.state !== 'running') return;
		const buffer = buffers.get('earth_invid_laser_powering_up');
		if (!buffer) return;
		const { ctx, out } = bus;
		for (const [key, item] of [...pendingCharges.entries()]) {
			pendingCharges.delete(key);
			const lateS = Math.max(0, ctx.currentTime - item.queuedAt);
			startCharge(ctx, out, item.event, buffer, ear, lateS);
		}
	}

	function playShot(ctx: AudioContext, out: AudioNode, event: InvidWeaponFire, ear: Ear | null) {
		// Smoothly hand off any warning still ringing for this exact weapon.
		cutCharge(event.key, ctx, HANDOFF_FADE_S);
		const buffer = buffers.get('invid_laser_1');
		if (!buffer) return;
		const cue = shotCue(event, ear, random);
		if (!cue) return;

		// Burst cap: fade the oldest burst tail so a burst of discs never stacks full clips.
		if (cue.burst) {
			const bursting = shots.filter((v) => v.burst);
			while (bursting.length >= burstCap) {
				const oldest = bursting.shift();
				if (oldest) evictShot(ctx, oldest, INVID_WEAPON_SOUND.tailCutS);
			}
		}

		// Global shot cap: displace the quietest active tail if this shot is louder.
		const slot = admitVoice(
			shots.map((v) => v.gain),
			cue.gain,
			shotCap
		);
		if (slot === null) return;
		if (slot >= 0) evictShot(ctx, shots[slot]!, INVID_WEAPON_SOUND.tailCutS);

		const t = ctx.currentTime;
		const naturalS = buffer.duration / cue.rate;
		const playS = cue.durationS !== undefined ? Math.min(cue.durationS, naturalS) : naturalS;
		const fadeIn = Math.min(cue.fadeInS, playS * 0.25);
		const fadeOut = Math.min(cue.fadeOutS, playS * 0.75);
		const endAt = t + playS;

		const source = ctx.createBufferSource();
		source.buffer = buffer;
		if (source.playbackRate) source.playbackRate.value = cue.rate;

		const env = ctx.createGain();
		env.gain.value = 0;
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(cue.gain, t + fadeIn);
		env.gain.setValueAtTime(cue.gain, Math.max(t + fadeIn, endAt - fadeOut));
		env.gain.linearRampToValueAtTime(0, endAt);

		const pan =
			cue.pan !== 0 && typeof ctx.createStereoPanner === 'function'
				? ctx.createStereoPanner()
				: null;
		source.connect(env);
		if (pan) {
			pan.pan.value = cue.pan;
			env.connect(pan);
			pan.connect(out);
		} else env.connect(out);

		const voice: ShotVoice = {
			key: event.key,
			weapon: event.weapon,
			burst: cue.burst,
			gain: cue.gain,
			source,
			env,
			pan
		};
		shots.push(voice);
		source.onended = () => {
			source.disconnect();
			env.disconnect();
			pan?.disconnect();
			const idx = shots.indexOf(voice);
			if (idx >= 0) shots.splice(idx, 1);
		};
		if (cue.durationS !== undefined) source.start(t, 0, playS * cue.rate);
		else source.start(t);
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(events, ear) {
			if (!events.length) return;
			lastEar = ear;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			for (const event of events) {
				if (event.kind === 'cancel') {
					cutCharge(event.key, ctx, INVID_WEAPON_SOUND.cancelFadeS);
					if (event.weapon === 'enforcerBeam') {
						for (const v of shots.filter((s) => s.key === event.key))
							evictShot(ctx, v, INVID_WEAPON_SOUND.cancelFadeS);
					}
				} else if (event.kind === 'charge') {
					cutCharge(event.key, ctx, INVID_WEAPON_SOUND.cancelFadeS);
					const buffer = buffers.get('earth_invid_laser_powering_up');
					if (!buffer) {
						pendingCharges.set(event.key, { event, queuedAt: ctx.currentTime });
						continue;
					}
					startCharge(ctx, out, event, buffer, ear);
				} else {
					playShot(ctx, out, event, ear);
				}
			}
		},
		frame(scouts, ear) {
			lastEar = ear;
			const bus = engine.bus();
			if (!bus || bus.ctx !== made) return;
			flushPending(ear);
			if (!charges.size || !ear) return;
			const byId = new Map<number, Scout>();
			for (const s of scouts) if (s.kind || s.discs) byId.set(s.id, s);
			const t = bus.ctx.currentTime;
			for (const voice of charges.values()) {
				const live = byId.get(voice.id);
				if (live) voice.at = invidWeaponAt(live, voice.weapon);
				const d = length(sub(voice.at, ear.eye));
				const g = chargeGainAt(voice.weapon, d);
				voice.gain = g;
				voice.level.gain.setTargetAtTime(g, t, FOLLOW_TAU);
				voice.pan?.pan.setTargetAtTime(weaponPan(voice.at, ear), t, FOLLOW_TAU);
			}
		},
		stop() {
			pendingCharges.clear();
			const ctx = made;
			for (const voice of charges.values()) {
				if (ctx) cancelChargeVoice(ctx, voice, INVID_WEAPON_SOUND.cancelFadeS);
			}
			charges.clear();
			for (const voice of [...shots]) {
				if (ctx) fadeOutNode(ctx, voice.source, voice.env, INVID_WEAPON_SOUND.tailCutS);
			}
			shots.length = 0;
		}
	};
}
