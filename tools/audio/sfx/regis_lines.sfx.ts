import { REGIS_WORDS } from '../../../src/core/earth/regisLines';
import type { SfxOneShot } from '../sfxEntry';

// The Regis's 71 lines (#3917): David's recordings, made with an ElevenLabs voice, her
// effect on them, 0.9-4.0 s, 44.1 kHz 16-bit stereo. Shipped whole, their silence as cut by
// David: only folded to mono, since each is placed where its Invid is (the two channels
// correlate at 0.99 or more in every one, and folding takes under 0.03 dB off any), and 3 dB
// down, since most peak at full scale. core/audio/regisVoice brings them to one loudness.
export default REGIS_WORDS.map(({ clip }) => ({
	name: clip,
	master: `${clip}.wav`,
	gainDb: -3,
	autoTrim: false as const,
	encode: { channels: 'mono' as const, aacKbps: 64 }
})) satisfies readonly SfxOneShot[];
