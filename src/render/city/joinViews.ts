/**
 * What a joined world's city draws besides itself (#3221): the depots, Minmei's
 * shops and their billboards, the hangars, the supplies, the pickups' beams. Each
 * is made the first time it is asked for, and the frame asks only once the page
 * plays in that city. A multiplayer join waits for the city before that, so it
 * asks here as it builds: their models and shaders come in under that wait, not
 * while the player already stands in the world behind the black. The kits keep
 * what they made, so the frame gets these same views.
 */
import type { Vec3 } from '../../core/math';
import type { CityBiome } from './biome';

export function askCityViews(
	city: Pick<CityBiome, 'depots' | 'cassette' | 'spacy' | 'supplies' | 'loot' | 'foot'>,
	/** Where the player starts. */
	eye: Vec3
): void {
	city.depots.view();
	city.cassette.view();
	city.cassette.boardView();
	// The hangars build on their first frame, not as the view is made (#1771).
	city.spacy?.view().frame(null, eye);
	city.supplies.view();
	city.loot.beams();
	// The window dolls, placed whole: in play it is a slice a frame (#1619), done seconds later.
	city.foot?.protoculture?.warmWindows(Infinity);
}
