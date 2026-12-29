// The GU-11's brass clatter (#2226, #2310): David's two shell recordings
// (#2327), played on the engine's bus so the Sound mute, the hidden-tab
// suspend and the MIA hush cover them. core/audio/casings decides which file
// plays and how loud; this fetches and decodes the files and plays each
// clatter as one voice, capped at CASINGS.voices.
import shells1Ogg from '../../assets/audio/sfx/shells_1.ogg?url';
import shells1Aac from '../../assets/audio/sfx/shells_1.m4a?url';
import shells2Ogg from '../../assets/audio/sfx/shells_2.ogg?url';
import shells2Aac from '../../assets/audio/sfx/shells_2.m4a?url';
import {
	CASINGS,
	CASINGS_IDLE,
	casingClink,
	type CasingSoundState,
	type CasingSurface,
	type ShellClip
} from '../core/audio/casings';
import type { CasingStrike } from '../core/gun/casings';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const SHELL_URLS: Readonly<Record<ShellClip, { ogg: string; aac: string }>> = {
	shells_1: { ogg: shells1Ogg, aac: shells1Aac },
	shells_2: { ogg: shells2Ogg, aac: shells2Aac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = SHELL_URLS;

export interface CasingsAudio {
	/** Casings struck the floor this frame on `surface`, `heightM` below the pod. */
	strikes(strikes: readonly CasingStrike[], surface: CasingSurface, heightM: number): void;
}

/**
 * Creates the GU-11 brass casing audio controller on `engine`'s bus: one
 * clatter per casing, timed to its first strike, past the voice cap dropped.
 * Starts fetching the recordings at once if the bus exists.
 */
export function createCasingsAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{
		lowPower,
		random = Math.random,
		canPlayOgg = () => new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== ''
	}: { lowPower: boolean; random?: () => number; canPlayOgg?: () => boolean }
): CasingsAudio {
	const maxVoices = lowPower ? CASINGS.voices.lowPower : CASINGS.voices.desktop;
	const buffers = new Map<ShellClip, AudioBuffer>();
	let made: BaseAudioContext | null = null;
	let state: CasingSoundState = CASINGS_IDLE;
	let activeUntil: number[] = [];

	function decode(ctx: BaseAudioContext, urls: { ogg: string; aac: string }): Promise<AudioBuffer> {
		const ogg = canPlayOgg();
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		return get(ogg ? urls.ogg : urls.aac).catch((first: unknown) =>
			get(ogg ? urls.aac : urls.ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: BaseAudioContext) {
		if (made === ctx) return;
		made = ctx;
		for (const clip of Object.keys(SHELL_URLS) as ShellClip[])
			decode(ctx, SHELL_URLS[clip])
				.then((buffer) => buffers.set(clip, buffer))
				.catch((error: unknown) => console.warn(`Brass sound ${clip} unavailable:`, error));
	}

	const bus0 = engine.bus();
	if (bus0) load(bus0.ctx);

	return {
		strikes(strikes, surface, heightM) {
			if (!strikes.length) return;
			const bus = engine.bus();
			if (!bus) return;
			const { ctx } = bus;
			load(ctx);
			const nowS = ctx.currentTime;
			activeUntil = activeUntil.filter((endS) => endS > nowS);
			const out = bus.outside ?? bus.out;
			for (const strike of strikes) {
				if (activeUntil.length >= maxVoices) return;
				const next = casingClink(state, strike, surface, heightM, random);
				state = next.state;
				const { play } = next;
				if (!play) continue;
				const buffer = buffers.get(play.clip);
				if (!buffer) continue;
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				source.playbackRate.value = play.rate;
				const gain = ctx.createGain();
				gain.gain.value = play.gain;
				const nodes: AudioNode[] = [source, gain];
				if (play.lowpassHz !== null) {
					const filter = ctx.createBiquadFilter();
					filter.type = 'lowpass';
					filter.frequency.value = play.lowpassHz;
					source.connect(filter);
					filter.connect(gain);
					nodes.push(filter);
				} else source.connect(gain);
				gain.connect(out);
				source.onended = () => {
					for (const node of nodes) node.disconnect();
				};
				source.start(nowS);
				activeUntil.push(nowS + buffer.duration / play.rate);
			}
		}
	};
}
