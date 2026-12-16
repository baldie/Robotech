/**
 * The endless-waves economy (#1616, David on a call, 2026-12-15): the Minmei
 * dolls found in the city become the run's money, the U.N. Spacy depots
 * (core/depot) its shop, and the gap between waves the shopping trip.
 *
 * - Every doll picked up adds one to the wallet (David: "you would just have
 *   dolls and there would be a count next to it"). With the economy on, dolls
 *   no longer raise the bars' max (#444): that is a store item now.
 * - The wallet carries over between waves (David: "That much I'm sure about").
 * - Between waves a countdown runs (`countdownMs`, in the waves' quiet); the
 *   next wave comes at zero, or at once on the Ready press.
 * - The store is open only in the countdown, to a pilot on foot within
 *   `reach` of a standing depot's rack (Scout's call: a wave stays about the
 *   fight). It sells the targeting beacon, a salvo restock, a dumbfire load
 *   and a max-meter upgrade (a stand-in until David names its object).
 *
 * Off by default, behind Options > Experimental > Endless economy (#255).
 * Engine-free and plain data: the wallet lives on the run (core/run
 * `wallet`), every buy is a press (`PRESSES`), every number a sim number.
 * Taste call (taste:pacing): every price and the countdown are guesses, not
 * yet seen by David.
 */

/** What a depot sells (#1616): the beacon, the two missile loads, the max-meter upgrade. */
export const STORE_ITEMS = ['beacon', 'swarm', 'rockets', 'max'] as const;
export type StoreItem = (typeof STORE_ITEMS)[number];

export const ECONOMY = {
	/**
	 * The countdown between waves, ms (Scout's 45 s, which David heard on the
	 * call): long enough to reach the nearest depot on foot and shop.
	 */
	countdownMs: 45000,
	/**
	 * Prices in dolls (Scout's rule, tuned only by David playing): a missile
	 * restock from one careful wave's dolls, the beacon a saving across
	 * waves, the max upgrade between.
	 */
	prices: { beacon: 8, swarm: 2, rockets: 3, max: 5 } satisfies Record<StoreItem, number>,
	/** Within this on plan (m) of a standing depot's rack, the pilot is at its store. */
	reach: 6,
	/** ...and this far over or under the rack (m): at street level, not a roof above it. */
	sameFloor: 2.5,
	/** Swarm Missiles bought: this many salvo ticks into the bay (the supply crate's fill). */
	swarmTicks: 4,
	/** Max-meter upgrades bought: ticks on every bar's max each (David's old protoculture tick). */
	maxTicks: 1
} as const;

export type EconomyTuning = {
	readonly countdownMs: number;
	readonly prices: Readonly<Record<StoreItem, number>>;
	readonly reach: number;
	readonly sameFloor: number;
	readonly swarmTicks: number;
	readonly maxTicks: number;
};

/** The pilot's dolls, and what of their gear came from a depot (#1616). */
export interface Wallet {
	readonly dolls: number;
	/** Max-meter upgrades bought this run: lost with the gear on a death once respawn exists. */
	readonly upgrades: number;
}

export function createWallet(): Wallet {
	return { dolls: 0, upgrades: 0 };
}

/** One doll picked up: one more in the wallet. */
export function earnDoll(w: Wallet, n = 1): Wallet {
	return { ...w, dolls: w.dolls + n };
}

export function priceOf(item: StoreItem, t: EconomyTuning = ECONOMY): number {
	return t.prices[item];
}

export function canAfford(w: Wallet, item: StoreItem, t: EconomyTuning = ECONOMY): boolean {
	return w.dolls >= priceOf(item, t);
}

/** `item` paid for: its price out of the wallet (an upgrade counted as gear). Null if short. */
export function pay(w: Wallet, item: StoreItem, t: EconomyTuning = ECONOMY): Wallet | null {
	if (!canAfford(w, item, t)) return null;
	return {
		dolls: w.dolls - priceOf(item, t),
		upgrades: w.upgrades + (item === 'max' ? 1 : 0)
	};
}

/** Whole seconds left on the countdown, rounded up: 45 at its start, 1 in its last second. */
export function secondsLeft(phaseMs: number, t: EconomyTuning = ECONOMY): number {
	return Math.max(0, Math.ceil((t.countdownMs - phaseMs) / 1000));
}

/** "0:45": the countdown as the HUD shows it. */
export function clockText(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** How the store is laid out on the HUD (#1616's `taste:ui` card): a chip row, or a list. */
export type StoreLook = 'row' | 'list';

const word = (search: string) =>
	new URLSearchParams(search).get('economy')?.trim().toLowerCase() ?? '';

/**
 * `?economy=row|list|on` (Options > Experimental > Endless economy, #1616):
 * the economy's rules, or null (today's: dolls raise every bar, no store).
 */
// Kill switch: sim (dolls stop raising the bars, the store sells, the countdown changes the waves).
export function pickEconomy(search: string): EconomyTuning | null {
	const w = word(search);
	return w === 'row' || w === 'list' || w === 'on' || w === '1' ? ECONOMY : null;
}

/** The store's layout on the HUD (#1616's card): the chip row unless `?economy=list`. */
// Kill switch: view (where the store's chips are drawn, nothing more).
export function pickStoreLook(search: string): StoreLook {
	return word(search) === 'list' ? 'list' : 'row';
}
