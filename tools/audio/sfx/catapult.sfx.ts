import type { SfxOneShot } from '../sfxEntry';

// The catapult's kick (#168): 1.48 s, the shuttle's hit 30 ms in, peaking
// at -2.3 dBFS, decayed by 1.3 s. Encoded as recorded, whole: the game
// starts it CATAPULT_OFFSET in, measured on the master (#1187).
export default { name: 'catapult', master: 'catapult.wav', autoTrim: false } satisfies SfxOneShot;
