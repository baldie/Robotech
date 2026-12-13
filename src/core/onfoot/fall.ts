/**
 * Fall damage on foot (#1127). David, 2026-12-12: "fall damage for player,
 * anything more than 2 stories = MIA". Raised a storey on 2026-12-13 (#1174):
 * "lets raise the falling damage = MIA 1 more story, it feels too punishing".
 *
 * A pilot who comes down more than three storeys (`3 * STOREY`, 12 m) is killed:
 * MIA, the same stamp and screen as a fatal hit on foot (death/pilotKilled,
 * from nowhere). A shorter fall does nothing: no partial damage, no limp.
 * The threshold is David's, not a taste guess.
 *
 * The fall is the drop in height (pilot `fell`), from the highest point since
 * the pilot last stood on something down to where they land, never the speed:
 * an awning or a ledge part way down breaks it into two shorter falls. What
 * carries the pilot (a lift's car or ride, the tram, the walked trains) sets
 * them down on their feet, and stairs and ramps keep them on their feet, so
 * none of those is ever a fall.
 *
 * Standard; `?falldeath=off` (the menu's Experimental section) is its kill
 * switch, and `?death=off` takes it with every other death. Engine-free.
 */
import { STOREY } from '../city/interior';

/** A fall further than this (m) is MIA: three storeys (#1174), from the city's own storey. */
export const FALL_DEATH = 3 * STOREY;

/** Whether a landing `fell` metres down kills, with the lethal drop `lethal` (null: nothing does). */
export function fatalFall(fell: number | null | undefined, lethal: number | null): boolean {
	return lethal !== null && fell != null && fell > lethal + 1e-6;
}

/** Fall death (#1127, standard): the lethal drop, or null with `?falldeath=off`. */
export function pickFallDeath(search: string): number | null {
	const word = new URLSearchParams(search).get('falldeath')?.trim().toLowerCase();
	return word === 'off' || word === '0' || word === 'false' ? null : FALL_DEATH;
}
