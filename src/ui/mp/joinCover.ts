/**
 * The black over a multiplayer join (#2876): the biome card's own screen with
 * the city's name and "Loading…", from the Join click until the joined world
 * has been drawn. Without it the title went and the frozen Prometheus deck
 * stood there while the city was built. View only: it covers, and decides
 * nothing. While it is up the frame leaves the card's screen to it (main.ts).
 */
import type { CardName } from '../../core/biomeCard/card';
import { SLOW_MS, type BiomeCardView } from '../biomeCard';

export interface JoinCover {
	readonly up: boolean;
	raise(): void;
	lower(): void;
}

/** `city` is where the join goes; `page` is the place the card names otherwise. */
export function createJoinCover(view: BiomeCardView, city: CardName, page: CardName): JoinCover {
	let up = false;
	return {
		get up() {
			return up;
		},
		raise() {
			if (up) return;
			up = true;
			view.name(city);
			// "Loading…" at once: this wait is always a load.
			view.show(1, SLOW_MS);
		},
		lower() {
			if (!up) return;
			up = false;
			view.show(0, 0);
			view.name(page);
		}
	};
}
