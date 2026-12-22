// Typed stubs for the tests of #2457: the wrong answers, so each test fails first.
import type { Placement } from './city/dressing';
import type { Box } from './collision/proxy';
import { hullProxies } from './collision/sdf1b';
import { PROMETHEUS_DECK } from './intro/launch';

export const DECK_GEAR = { laneClear: 50 } as const;

/** Two pieces in one place: across the lane and off both sides of the deck, behind the fighter, on nothing. */
const wrong = (): Placement => ({
	item: 'deckgear/tank' as Placement['item'],
	x: PROMETHEUS_DECK.islandX + 100,
	y: PROMETHEUS_DECK.top + 50,
	z: PROMETHEUS_DECK.z,
	yaw: 0,
	scale: 1,
	prop: -1
});
const pieces: readonly Placement[] = [wrong(), wrong()];

export const deckGear = (): readonly Placement[] => pieces;
export const deckGearDrawn = (_lowPower: boolean): readonly Placement[] => pieces;
export const deckGearSolid = (_p: Placement): boolean => true;
export const deckGearBox = (p: Placement): Box => ({
	center: { x: p.x, y: p.y, z: p.z },
	half: { x: 5, y: 5, z: 400 },
	orientation: { x: 0, y: 0, z: 0, w: 1 }
});
export const spaceHull = (): { readonly sealed: readonly Box[]; readonly open: readonly Box[] } =>
	hullProxies();
