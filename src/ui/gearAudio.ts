// The fighter's landing gear, heard (#1513): David's landing-gear clip as it
// goes down or comes up, and the cars' tire squeal on a touchdown, on the
// engine's bus so the Sound mute and the hidden-tab suspend cover them.
// core/audio/gear says what plays for each step's `landing` event; this
// fetches, decodes and plays. Render only reacts: nothing here decides what
// the gear did.
import gearOgg from '../../assets/audio/sfx/landing_gear.ogg?url';
import gearAac from '../../assets/audio/sfx/landing_gear.m4a?url';
import squeal1Ogg from '../../assets/audio/sfx/tire_squeal_1.ogg?url';
import squeal1Aac from '../../assets/audio/sfx/tire_squeal_1.m4a?url';
import squeal2Ogg from '../../assets/audio/sfx/tire_squeal_2.ogg?url';
import squeal2Aac from '../../assets/audio/sfx/tire_squeal_2.m4a?url';
import { gearCues, type GearClip, type GearHeard } from '../core/audio/gear';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const GEAR_URLS: Readonly<Record<GearClip, { ogg: string; aac: string }>> = {
	landing_gear: { ogg: gearOgg, aac: gearAac },
	tire_squeal_1: { ogg: squeal1Ogg, aac: squeal1Aac },
	tire_squeal_2: { ogg: squeal2Ogg, aac: squeal2Aac }
};

/** The gear's own clip for the audio check (ui/lazySfxFiles, #3721); tire squeals belong to driveAudio. */
export const lazySfx = { landing_gear: GEAR_URLS.landing_gear } as const;

export interface GearAudio {
	/** Fetches the clips once the bus exists, ahead of the first landing. */
	warm(): void;
	/** One step's `landing` event; `pick` (the run's step count) chooses the squeal's take. */
	step(heard: GearHeard, pick: number): void;
}

export function createGearAudio(engine: Pick<EngineAudio, 'bus'>): GearAudio {
	const buffers = new Map<GearClip, AudioBuffer>();
	let made: AudioContext | null = null;

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		const vorbis = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		for (const clip of Object.keys(GEAR_URLS) as GearClip[]) {
			const u = GEAR_URLS[clip];
			get(vorbis ? u.ogg : u.aac)
				.catch(() => get(vorbis ? u.aac : u.ogg))
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Landing gear sound ${clip} unavailable:`, error));
		}
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		step(heard, pick) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			load(ctx);
			if (ctx.state !== 'running') return;
			for (const cue of gearCues(heard, pick)) {
				const buffer = buffers.get(cue.clip);
				if (!buffer) continue;
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				const gain = ctx.createGain();
				gain.gain.value = cue.gain;
				source.connect(gain);
				gain.connect(out);
				source.onended = () => {
					source.disconnect();
					gain.disconnect();
				};
				source.start();
			}
		}
	};
}
