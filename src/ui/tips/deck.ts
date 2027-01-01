/**
 * Which tip is next (#4108). In the order listed, best first, and this device
 * keeps which it has shown in each place, so every one shows before any repeats.
 * A tip counts as shown once it was up long enough to read; one cut off comes
 * first next time. Where storage is blocked, a load starts anywhere.
 */
import type { Biome } from '../../core/city/pick';
import { TIPS, type Tip } from './tips';

export const TIPS_KEY = 'robotech.tips';

/** What a device keeps of a place: the tips it has shown, and whether it has loaded it before. */
interface Kept {
	readonly shown: readonly string[];
	readonly been: boolean;
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export interface TipDeck {
	/** The tip to show in `place`, after `last` if one was up; null for a place with none. */
	next(place: Biome, last?: Tip | null): Tip | null;
	/** `tip` was up long enough to read. */
	read(tip: Tip): void;
	/** `place` finished loading: the tips kept for a second visit may show from the next load on. */
	loaded(place: Biome): void;
}

const NOTHING: Kept = { shown: [], been: false };

export function createTipDeck(
	store: Store | null,
	tips: readonly Tip[] = TIPS,
	random: () => number = Math.random
): TipDeck {
	/** This page's own copy: it holds where the store does not. */
	let kept: Partial<Record<Biome, Kept>> = {};
	let blocked = !store;
	try {
		const parsed: unknown = JSON.parse(store?.getItem(TIPS_KEY) ?? '{}');
		if (parsed && typeof parsed === 'object') kept = clean(parsed as Record<string, unknown>);
	} catch (error) {
		// A damaged value starts over; a store that throws is blocked.
		blocked ||= !(error instanceof SyntaxError);
	}
	const of = (place: Biome) => kept[place] ?? NOTHING;
	const keep = (place: Biome, now: Kept) => {
		kept = { ...kept, [place]: now };
		try {
			store?.setItem(TIPS_KEY, JSON.stringify(kept));
		} catch {
			// It holds for this page.
		}
	};
	return {
		next(place, last = null) {
			const { been } = of(place);
			const all = tips.filter((t) => t.place === place && (been || !t.secondVisit));
			if (!all.length) return null;
			if (blocked) {
				const at = last ? all.indexOf(last) + 1 : Math.floor(random() * all.length);
				return all[at % all.length]!;
			}
			const left = all.filter((t) => t !== last && !of(place).shown.includes(t.id));
			if (left.length) return left[0]!;
			// Round again.
			keep(place, { shown: [], been });
			return all.find((t) => t !== last) ?? all[0]!;
		},
		read(tip) {
			const { shown, been } = of(tip.place);
			if (!shown.includes(tip.id)) keep(tip.place, { shown: [...shown, tip.id], been });
		},
		loaded(place) {
			if (!of(place).been) keep(place, { ...of(place), been: true });
		}
	};
}

/** What was stored, with anything that is not a place's own record left out. */
function clean(raw: Record<string, unknown>): Partial<Record<Biome, Kept>> {
	const out: Partial<Record<Biome, Kept>> = {};
	for (const place of ['space', 'city', 'earth'] as const) {
		const one = raw[place] as Partial<Kept> | null | undefined;
		if (!one || typeof one !== 'object') continue;
		out[place] = {
			shown: Array.isArray(one.shown) ? one.shown.filter((id) => typeof id === 'string') : [],
			been: one.been === true
		};
	}
	return out;
}
