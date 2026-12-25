// A cracked cell's hum (#2900): the Cyclone's own (core/audio/cycloneHum), from
// where the cell lies, on the engine's bus. Loaded with the first one thrown.
// One voice, the nearest's; made when it is first heard and taken down once silent.
import {
	HUMS,
	STOPPED,
	humMix,
	looseShare,
	stepSpool,
	type Hum,
	type HumName
} from '../core/audio/cycloneHum';
import { tramChimePan, type TramEar } from '../core/audio/tram';
import type { Vec3 } from '../core/math';
import { voice, type Voice } from './cycloneHumAudio';

/** A frame longer than this (s) is a stall. */
const MOST_S = 0.1;

export interface DecoyHumAudio {
	/** Every frame: where those calling lie, and the ear. Null holds it, silent: paused. */
	frame(calling: readonly Vec3[] | null, ear: TramEar | null): void;
	/** Whether it sounds now, for the checks. */
	readonly sounding: boolean;
}

export function createDecoyHumAudio(
	engine: { bus(): { ctx: BaseAudioContext; out: AudioNode } | null },
	name: HumName
): DecoyHumAudio {
	const hum: Hum = HUMS[name];
	let made: BaseAudioContext | null = null;
	let last = 0;
	let spool = STOPPED;
	/** Where the one heard lies: it dies from there. */
	let at: Vec3 | null = null;
	let playing: { voice: Voice; pan: StereoPannerNode | null } | null = null;
	return {
		frame(calling, ear) {
			const bus = engine.bus();
			if (!bus) return;
			const { ctx, out } = bus;
			if (made !== ctx) {
				made = ctx;
				last = ctx.currentTime;
				playing = null;
			}
			const dt = Math.min(MOST_S, Math.max(0, ctx.currentTime - last));
			last = ctx.currentTime;
			const off = (p: Vec3) =>
				ear ? Math.hypot(p.x - ear.eye.x, p.y - ear.eye.y, p.z - ear.eye.z) : Infinity;
			if (calling) {
				const [near] = [...calling].sort((a, b) => off(a) - off(b));
				if (near) at = near;
				spool = stepSpool(spool, near ? 'on' : 'dying', dt, hum);
			}
			if (spool.up <= 0 || !at) {
				playing?.voice.stop();
				playing = null;
				return;
			}
			const mix = humMix(hum, { speed: 0, boost: 0 }, spool.up);
			if (!playing) {
				const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
				pan?.connect(out);
				playing = { voice: voice(ctx, pan ?? out, hum, mix), pan };
			}
			playing.voice.set(mix, calling ? looseShare(off(at)) : 0);
			playing.pan?.pan.setTargetAtTime(tramChimePan(at, ear), ctx.currentTime, 0.03);
		},
		get sounding() {
			return !!playing;
		}
	};
}
