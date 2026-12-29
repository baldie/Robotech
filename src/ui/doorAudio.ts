// The shutters' sounds (#420): David's door recordings, played on the
// engine's bus so the Sound mute and the hidden-tab suspend cover them.
// core/audio/doors decides which file plays and how loud; this fetches and
// decodes the files, and plays each as one voice. #465's lift doors reuse it.
import door1Ogg from '../../assets/audio/sfx/door_1.ogg?url';
import door1Aac from '../../assets/audio/sfx/door_1.m4a?url';
import door2Ogg from '../../assets/audio/sfx/door_2.ogg?url';
import door2Aac from '../../assets/audio/sfx/door_2.m4a?url';
import door3Ogg from '../../assets/audio/sfx/door_3.ogg?url';
import door3Aac from '../../assets/audio/sfx/door_3.m4a?url';
import { DOORS_IDLE, doorSound, type DoorClip, type DoorState } from '../core/audio/doors';
import type { EngineAudio } from './engineAudio';

/** Each clip's built URLs: the OGG and its AAC twin for Safari (tools/audio/sfx-loops). */
export const DOOR_URLS: Readonly<Record<DoorClip, { ogg: string; aac: string }>> = {
	door_1: { ogg: door1Ogg, aac: door1Aac },
	door_2: { ogg: door2Ogg, aac: door2Aac },
	door_3: { ogg: door3Ogg, aac: door3Aac }
};

/** Files registered with the audio check (ui/lazySfxFiles, #3721). */
export const lazySfx = DOOR_URLS;

export interface DoorAudio {
	/** Fetches the files once the bus exists: call while the pilot is out, before the first door. */
	warm(): void;
	/** A shutter `d` metres on plan from the pilot started going up, or coming down. */
	play(kind: 'open' | 'close', d: number): void;
}

export function createDoorAudio(
	engine: Pick<EngineAudio, 'bus'>,
	{ random = Math.random }: { random?: () => number } = {}
): DoorAudio {
	let state: DoorState = DOORS_IDLE;
	const buffers = new Map<DoorClip, AudioBuffer>();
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
		for (const clip of Object.keys(DOOR_URLS) as DoorClip[])
			decode(ctx, DOOR_URLS[clip])
				.then((buffer) => buffers.set(clip, buffer))
				.catch((error: unknown) => console.warn(`Door sound ${clip} unavailable:`, error));
	}

	return {
		warm() {
			const bus = engine.bus();
			if (bus) load(bus.ctx);
		},
		play(kind, d) {
			const bus = engine.bus();
			if (!bus) return;
			load(bus.ctx);
			const next = doorSound(state, kind, d, random);
			state = next.state;
			const { play } = next;
			const buffer = buffers.get(play.clip);
			if (!buffer) return;
			const { ctx, out } = bus;
			const source = ctx.createBufferSource();
			source.buffer = buffer;
			source.playbackRate.value = play.rate;
			const gain = ctx.createGain();
			gain.gain.value = play.gain;
			source.connect(gain);
			gain.connect(out);
			source.onended = () => {
				source.disconnect();
				gain.disconnect();
			};
			source.start();
		}
	};
}
