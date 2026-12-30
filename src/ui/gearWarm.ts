// What main does each step about the landing gear's sound (#3793): ask for the
// module, and warm it again, because the bus (and so the AudioContext) only
// exists after the first gesture and the one warm at import can miss it.
import type { GearAudio } from './gearAudio';

export function gearStepWarm(gear: GearAudio | null, hasGear: boolean, ask: () => void): void {
	if (!hasGear) return;
	ask();
	gear?.warm();
}
