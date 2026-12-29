import type { SfxOneShot } from '../sfxEntry';

// The default Zentradi chatter (#1588): zentradi_chatter.wav pitched -2 semitones
// with the formants -1.5 (two rubberband passes), a gentle -3 dB high shelf at
// 3 kHz (spectral centroid -11.5%), then 3.3 dB up through a -4 dBFS limiter
// to the old -13.6 LUFS. 11.79 s, the call-outs at the same times (envelope lag
// 4 ms). Never trimmed, for CHATTER_TAKES' seeks. Miriya keeps her _b.
export default {
	name: 'zentradi_chatter_low',
	master: 'zentradi_chatter_low.wav',
	autoTrim: false
} satisfies SfxOneShot;
