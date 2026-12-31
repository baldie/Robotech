// Every pose the viewer has (#4054). A new one is an entry in its caste's file; a new
// caste, a file and a word here.
import type { PoseCaste, PoseClip } from '../poseTape';
import { ENFORCER_CASTE } from './enforcer';
import { ROYAL_CASTES } from './royal';
import { SCOUT_CASTE } from './scout';
import { SOLDIER_CASTE } from './soldier';
import { TROOPER_CASTE } from './trooper';

export const CASTES: readonly PoseCaste[] = [
	SCOUT_CASTE,
	SOLDIER_CASTE,
	TROOPER_CASTE,
	ENFORCER_CASTE,
	...ROYAL_CASTES
];

/** The clip `<caste>:<pose>` names; null for none. */
export function clipOf(what: string): { caste: PoseCaste; clip: PoseClip } | null {
	const [who, word] = what.split(':');
	const caste = CASTES.find((c) => c.word === who);
	const clip = caste?.clips.find((c) => c.word === word);
	return caste && clip ? { caste, clip } : null;
}
