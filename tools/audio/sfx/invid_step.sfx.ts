import type { SfxOneShot } from '../sfxEntry';

// David's non-Scout Invid footstep on Earth (#4382): supplied as 44.1 kHz
// stereo Ogg Vorbis (0.765 s, -27.4 LUFS, true peak -18.3 dBFS), decoded to
// 32-bit float WAV by `npm run audio:add`, kept whole by auto-trim (sound
// begins at 0 s), and folded to mono by ENCODE_DEFAULT (shipped mono Ogg:
// -30.6 LUFS, true peak -18.1 dBFS, 8.6 KB; AAC: -30.5 LUFS, -18.4 dBFS,
// 10.2 KB; stereo-equivalent -27.6 LUFS). Played by core/audio/invidSteps +
// ui/invidStepAudio for Soldier, Shock Trooper and Enforcer footsteps; Scouts
// retain their existing Zentraedi footstep audio.
export default { name: 'invid_step', master: 'invid_step.wav' } satisfies SfxOneShot;
