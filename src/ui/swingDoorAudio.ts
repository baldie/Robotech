/**
 * The Earth town's wooden doors (#3366, #3456): David's door open and close
 * recordings, played on the engine's bus so Sound mute, the hidden tab and
 * MIA's hush cover them. core/audio/swingDoors decides which clip plays, how
 * loud and how fast; this fetches and decodes the files and plays each event
 * panned toward the doorway.
 */
import openOgg from '../../assets/audio/sfx/earth_door_open.ogg?url';
import openAac from '../../assets/audio/sfx/earth_door_open.m4a?url';
import closeOgg from '../../assets/audio/sfx/earth_door_close.ogg?url';
import closeAac from '../../assets/audio/sfx/earth_door_close.m4a?url';
import { alarmVoice } from '../core/audio/carAlarm';
import type { Ear } from '../core/audio/intruder';
import {
	SWING_DOORS_IDLE,
	swingDoorSound,
	swingGain,
	type SwingDoorClip,
	type SwingDoorState
} from '../core/audio/swingDoors';
import type { DoorSwing } from '../core/earth/swingDoors';
import { length, sub } from '../core/math';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const SWING_DOOR_URLS: Readonly<Record<SwingDoorClip, { ogg: string; aac: string }>> = {
	earth_door_open: { ogg: openOgg, aac: openAac },
	earth_door_close: { ogg: closeOgg, aac: closeAac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = SWING_DOOR_URLS;

export interface SwingDoorAudio {
	/** Fetches the files once the bus exists: call while on Earth, before the first door swings. */
	warm(): void;
	/** Plays the loudest swing of each kind this step, panned toward its doorway. */
	play(swings: readonly DoorSwing[], ear: Ear | null): void;
}

export function createSwingDoorAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ random = Math.random }: { random?: () => number } = {}
): SwingDoorAudio {
	let state: SwingDoorState = SWING_DOORS_IDLE;
	const buffers = new Map<SwingDoorClip, AudioBuffer>();
	let made: AudioContext | null = null;

	function decode(ctx: AudioContext, urls: { ogg: string; aac: string }): Promise<AudioBuffer> {
		const ogg = new Audio().canPlayType('audio/ogg; codecs="vorbis"') !== '';
		const get = async (url: string) => {
			const response = await fetch(url);
			if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
			return ctx.decodeAudioData(await response.arrayBuffer());
		};
		return get(ogg ? urls.ogg : urls.aac).catch((first: unknown) =>
			get(ogg ? urls.aac : urls.ogg).catch(() => Promise.reject(first))
		);
	}

	function load(ctx: AudioContext) {
		if (made === ctx) return;
		made = ctx;
		buffers.clear();
		for (const clip of Object.keys(SWING_DOOR_URLS) as SwingDoorClip[])
			decode(ctx, SWING_DOOR_URLS[clip])
				.then((buffer) => {
					if (made === ctx) buffers.set(clip, buffer);
				})
				.catch((error: unknown) => console.warn(`Earth door sound ${clip} unavailable:`, error));
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		play(swings, ear) {
			const bus = swings.length && ear ? engine.bus() : null;
			if (!bus || !ear) return;
			const { ctx, out } = bus;
			load(ctx);
			// A door's two leaves go together: each kind is heard once a step, at its loudest.
			const loudest = new Map<DoorSwing['kind'], { swing: DoorSwing; d: number; gain: number }>();
			for (const swing of swings) {
				const d = length(sub(swing.at, ear.eye));
				const gain = swingGain(swing, d);
				if (gain > (loudest.get(swing.kind)?.gain ?? 0.001))
					loudest.set(swing.kind, { swing, d, gain });
			}
			for (const { swing, d } of loudest.values()) {
				const next = swingDoorSound(state, swing, d, random);
				if (!next) continue;
				state = next.state;
				const { play } = next;
				const buffer = buffers.get(play.clip);
				if (!buffer) continue;
				const source = ctx.createBufferSource();
				source.buffer = buffer;
				source.playbackRate.value = play.rate;
				const level = ctx.createGain();
				level.gain.value = play.gain;
				const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
				source.connect(level);
				if (pan) {
					pan.pan.value = alarmVoice(swing.at, ear).pan;
					level.connect(pan);
					pan.connect(out);
				} else level.connect(out);
				source.onended = () => {
					source.disconnect();
					level.disconnect();
					pan?.disconnect();
				};
				source.start();
			}
		}
	};
}
