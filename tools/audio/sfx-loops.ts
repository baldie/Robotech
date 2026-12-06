/**
 * The engine loops (#92): which master each is cut from and how. Shared by
 * tools/audio/encode-sfx.ts, which encodes them with ffmpeg, and by
 * sfx-loops.test.ts, which checks the committed loops.json and encoded files
 * against this arithmetic without ffmpeg.
 */
import { BURNER_HEADROOM_DB } from '../../src/core/audio/engine';
import { crossfadeLoop, grainLoop, type Pcm } from './loops';

/** Seconds of guard band either side of each loop; see withGuards. */
export const GUARD_S = 0.1;

export interface SfxLoop {
	readonly name: string;
	readonly master: string;
	readonly make: (pcm: Pcm) => Pcm;
	/**
	 * dB applied before encoding, for headroom against codec overshoot. The
	 * game must give it back in its gain constant, or the mix changes.
	 */
	readonly gainDb?: number;
}

export const SFX_LOOPS: readonly SfxLoop[] = [
	{
		// Steady roar all the way through; a quarter-second crossfade hides the seam.
		name: 'jet_engine_loop',
		master: 'jet_engine.wav',
		make: (pcm) => crossfadeLoop(pcm, Math.round(0.25 * pcm.rate))
	},
	{
		// A one-shot: ignition, ~0.55 s of full burn from 0.30 s, then a long
		// decay. The loop is grains of the full-burn stretch only.
		name: 'afterburner_loop',
		master: 'afterburner.wav',
		// Near full scale already; Vorbis overshot to +0.5 dBFS (#117).
		gainDb: -BURNER_HEADROOM_DB,
		make: (pcm) =>
			grainLoop(pcm, {
				from: Math.round(0.3 * pcm.rate),
				to: Math.round(0.86 * pcm.rate),
				grain: 2 * Math.round(0.1 * pcm.rate),
				hops: 20,
				seed: 92
			})
	}
];

/** The two encodings every loop ships in, as src/ui/engineAudio.ts loads them. */
export const SFX_EXTENSIONS = ['ogg', 'm4a'] as const;
