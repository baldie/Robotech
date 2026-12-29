/**
 * Scrap, heard (#3438): metal being worked at for as long as the hold lasts, and a
 * clatter as the pieces come out. Synthesised, so nothing is downloaded; on the
 * engine's bus, so Sound mute, the hidden tab and MIA's hush cover it. The Invid
 * hear none of it.
 *
 * Stand-ins until David brings recordings, which win (taste:audio): every number a guess.
 */
import { seeded } from '../core/breach/random';
import type { EngineAudio } from './engineAudio';

export const SCRAP_SOUND = {
	/** Metal worked at: a tap or a scrape each so often (ms), and how loud. */
	work: { everyMs: 230, gain: 0.13 },
	/** What each piece of the clatter rings at (Hz), how long (s), and how loud. */
	clatter: { hz: [1180, 1730, 2410, 3150], forS: 0.22, gapS: 0.055, gain: 0.16 }
} as const;

export interface ScrapAudio {
	/** Each step of the sim: worked at, or not. */
	work(working: boolean, clock: number): void;
	/** `pieces` coming out. */
	clatter(pieces: number): void;
}

export function createScrapAudio(engine: Pick<EngineAudio, 'bus'>): ScrapAudio {
	const rnd = seeded(3438);
	let next = 0;
	/** One struck bit of metal: two partials that are no chord, dying away. */
	function ring(at: number, hz: number, forS: number, gain: number) {
		const bus = engine.bus();
		if (!bus || bus.ctx.state !== 'running') return;
		const { ctx, out } = bus;
		const t = ctx.currentTime + at;
		const env = ctx.createGain();
		env.gain.setValueAtTime(0, t);
		env.gain.linearRampToValueAtTime(gain, t + 0.003);
		env.gain.exponentialRampToValueAtTime(0.0005, t + forS);
		env.connect(out);
		[1, 2.76].forEach((k, n) => {
			const osc = ctx.createOscillator();
			osc.type = n ? 'sine' : 'triangle';
			osc.frequency.value = hz * k;
			osc.connect(env);
			osc.start(t);
			osc.stop(t + forS + 0.02);
			if (n) osc.onended = () => env.disconnect();
		});
	}
	return {
		work(working, clock) {
			if (!working) {
				next = 0;
				return;
			}
			if (clock < next) return;
			const { everyMs, gain } = SCRAP_SOUND.work;
			next = clock + everyMs * (0.7 + 0.6 * rnd());
			ring(0, 420 + 380 * rnd(), 0.07 + 0.05 * rnd(), gain * (0.6 + 0.4 * rnd()));
		},
		clatter(pieces) {
			const { hz, forS, gapS, gain } = SCRAP_SOUND.clatter;
			for (let k = 0; k < pieces + 2; k++)
				ring(
					k * gapS * (0.7 + 0.6 * rnd()),
					hz[k % hz.length]! * (0.92 + 0.16 * rnd()),
					forS * (0.7 + 0.5 * rnd()),
					gain * (1 - k * 0.1)
				);
		}
	};
}
