import type { SfxOneShot } from '../sfxEntry';

// zentradi_chatter.wav (#1257), David's chatter cut to six call-outs (11.79 s,
// -13.6 LUFS), is no longer shipped (#1588): it stays as a master, the source
// zentradi_chatter_low and Miriya's voice were made from, so it has no entry
// and no .ogg or .m4a.
// Miriya's voice (#1462, card #1568: B): a pitch-shifted copy of
// zentradi_chatter.wav, made with ffmpeg's rubberband (channels together,
// pitch quality), 11.79 s like it so CHATTER_TAKES seek into the same call-outs,
// brought back to its -13.6 LUFS through a -4 dBFS limiter: peak -4.0 dBFS.
// +5 semitones, the formants raised 3 of them (a lighter speaker). Never
// trimmed, for the seeks.
export default {
	name: 'zentradi_chatter_miriya_b',
	master: 'zentradi_chatter_miriya_b.wav',
	autoTrim: false
} satisfies SfxOneShot;
