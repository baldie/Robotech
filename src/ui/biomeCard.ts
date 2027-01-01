/**
 * The biome card's screen (#1756, core/biomeCard): black, the biome's name in
 * amber, its line under it. Only reads the card: how black, and whether the
 * wait has run long enough to say it is still working.
 */
import { biomeName, type CardName } from '../core/biomeCard/card';
import { BIOMES, type Biome } from '../core/city/pick';
import type { TipLine } from './tips/tipLine';

/** After this long in the black, a quiet "Loading" shows under the name. */
export const SLOW_MS = 3000;

export interface BiomeCardView {
	/** How black (1 to 0); 0 hides it. `waitedMs` is the time in the black so far. */
	show(cover: number, waitedMs: number): void;
	/** The place it names: the city's on the arrival into it (#2006). */
	name(name: CardName): void;
}

/** `tips`: the line under it (#4108), told how black it is over the place it names. */
export function createBiomeCardView(
	root: HTMLElement,
	name: CardName,
	tips?: TipLine
): BiomeCardView {
	let place: Biome = 'space';
	const setName = (said: CardName) => {
		place = BIOMES.find((b) => biomeName(b).name === said.name) ?? place;
		root.querySelector('.biome-card-name')!.textContent = said.name;
		root.querySelector('.biome-card-line')!.textContent = said.line;
	};
	setName(name);
	const slow = root.querySelector<HTMLElement>('.biome-card-slow')!;
	let lastCover = -1;
	let lastSlow: boolean | null = null;
	return {
		name: setName,
		show(cover, waitedMs) {
			if (cover !== lastCover) {
				lastCover = cover;
				root.hidden = cover <= 0;
				root.style.opacity = String(cover);
			}
			const isSlow = cover >= 1 && waitedMs >= SLOW_MS;
			if (isSlow !== lastSlow) {
				lastSlow = isSlow;
				slow.hidden = !isSlow;
			}
			// Space's card is mostly short: a tip only once it says it is still loading.
			if (cover < 1 || isSlow || place !== 'space') tips?.cover(place, cover);
		}
	};
}
