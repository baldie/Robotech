/**
 * The endless-waves economy (#1616, David on a call, 2026-12-15; v2 #1822,
 * David with Scout, 2026-12-16 to 17): the Minmei dolls found in the city are
 * the run's money (Protoculture on screen, #1723), the U.N. Spacy depots
 * (core/depot) its shop, and the gap between waves the shopping trip.
 *
 * - A doll is worth what it shows (#1822): an indoor one 2, a rooftop or
 *   window one 4 (`dollWorth`), and a worth-4 doll stands half again as tall
 *   (`dollScale`). With the economy on, dolls no longer raise the bars' max (#444).
 * - The city starts with about a third of its dolls and each cleared wave
 *   brings about 10 Protoculture more (`DOLLS`, core/economy/dolls): "Appear
 *   over time" (David). Stalling a wave earns nothing new.
 * - The wallet carries over between waves (David: "That much I'm sure about").
 * - Between waves a countdown runs (`countdownMs`, in the waves' quiet); the
 *   next wave comes at zero, or at once on the Ready press.
 * - The store is open only in the countdown, to a pilot on foot stepped up to
 *   (`reach`) one of a depot's consoles (#2176, core/depot/console): one in its
 *   room, one in the bunker below. Elsewhere in either room it stays shut. It sells the two missile loads, the
 *   targeting beacon and four upgrade lines of three levels each: rate of
 *   fire, gun capacity, damage and armour plating (#1822). The upgrades are
 *   lines in the list only, with nothing on the rack (David: "they'll only be
 *   an upgrade in the depot menu").
 * - Upgrades belong to the pilot (#1822 review 2): they live on the wallet, so
 *   they survive the Veritech lost to the spare (#451) and go only with the
 *   run. In co-op a death costs one level of each line (`afterDeath`), and the
 *   bought missiles and beacon with it (#1688): `Wallet.loaded` is what of the
 *   bay was bought, `bayAfterDeath` what the machine they return in holds.
 *
 * On for everyone in the city (David, #1777 A); space has none.
 * Engine-free and plain data: the wallet lives on the run (core/run
 * `wallet`), every buy is a press (`PRESSES`), every number a sim number.
 * Taste call (taste:pacing): every price, size and worth is a guess, not yet
 * seen by David (Taste.md).
 */

/** The upgrade lines (#1822): three levels each, nothing on the rack. */
export const UPGRADES = ['rate', 'capacity', 'damage', 'armour'] as const;
export type Upgrade = (typeof UPGRADES)[number];

/** What a depot sells (#1822), in the list's order: the two missile loads, the beacon, the four upgrades. */
export const STORE_ITEMS = ['swarm', 'rockets', 'beacon', ...UPGRADES] as const;
export type StoreItem = (typeof STORE_ITEMS)[number];

/** What the Earth town's trucks sell (#2903, #3439, core/earth/truckStep), in the list's order. Paid in scrap (#3438). */
export const TRUCK_ITEMS = ['tank', 'blaster', 'gun', 'missiles', 'canister', 'mines'] as const;
export type TruckItem = (typeof TRUCK_ITEMS)[number];

/** Anything a buy press may ask for, at a depot or a truck. */
export type Goods = StoreItem | TruckItem;

/** The items bought once at a flat price: the missile loads and the beacon. */
export type Supply = Exclude<StoreItem, Upgrade>;

export const isUpgrade = (item: StoreItem): item is Upgrade =>
	(UPGRADES as readonly string[]).includes(item);

export const ECONOMY = {
	/**
	 * The countdown between waves, ms (#2177: Scout's 75 s, taste:pacing guess,
	 * up from #1616's 45 s): long enough to finish a fight, spot a depot, land
	 * and shop without rushing. Ready still ends it early.
	 */
	countdownMs: 75000,
	/**
	 * Flat prices in Protoculture (#1822, Scout's numbers from David's call;
	 * pacing guesses): a careful wave pays about 10, so a restock is the
	 * everyday buy and the beacon a saving. They never inflate through endless.
	 */
	prices: { swarm: 4, rockets: 5, beacon: 16 } satisfies Record<Supply, number>,
	/** Each upgrade level's price, in order; the line's length is its levels (3). */
	levels: {
		rate: [6, 10, 14],
		capacity: [6, 10, 14],
		damage: [6, 10, 14],
		armour: [8, 12, 16]
	} satisfies Record<Upgrade, readonly number[]>,
	/** Rate of fire: the gun pod fires this share faster a level (1,200, 1,440, 1,680, 1,920 a minute). */
	ratePerLevel: 0.2,
	/** Gun capacity: ticks more on the pod's meter a level (10, 13, 16, 19). */
	capacityTicks: 3,
	/** Damage: this share more per round a level (David: "maxed out after a number of upgrades"). */
	damagePerLevel: 0.25,
	/** Armour plating: hull hits more under the shield a level (3, 4, 5, 6). */
	armourHits: 1,
	/** Within this on plan (m) of a store console's sides, the pilot has stepped up to it (#2176; pacing guess). */
	reach: 1.4,
	/** ...and this far over or under its foot (m): in its room, not on the apron above it. */
	sameFloor: 2.5,
	/** Swarm Missiles bought: this many salvo ticks into the bay (the supply crate's fill). */
	swarmTicks: 4
} as const;

export type EconomyTuning = {
	readonly countdownMs: number;
	/** Pause the countdown while at the depot store in single player (#2177); default true, `?storepause=off` (`sim`) sets false. */
	readonly pauseInStore?: boolean;
	readonly prices: Readonly<Record<Supply, number>>;
	readonly levels: Readonly<Record<Upgrade, readonly number[]>>;
	readonly ratePerLevel: number;
	readonly capacityTicks: number;
	readonly damagePerLevel: number;
	readonly armourHits: number;
	readonly reach: number;
	readonly sameFloor: number;
	readonly swarmTicks: number;
};

export type Levels = Readonly<Record<Upgrade, number>>;

export const NO_LEVELS: Levels = { rate: 0, capacity: 0, damage: 0, armour: 0 };

/** The pilot's Protoculture, and what they bought that stays with them (#1616, #1822). */
export interface Wallet {
	/** Protoculture held (the field keeps its first name: each was a doll, #1616). */
	readonly dolls: number;
	/** Each upgrade line's level, 0 to its length (#1822). */
	readonly levels: Levels;
	/**
	 * The targeting beacon this pilot bought (#1822 review 3): `held` while it
	 * is out of its home (in the hand, or lying where it was dropped), `owed`
	 * once it went home unspent, when it waits at any depot for free. Absent
	 * for neither.
	 */
	readonly beacon?: 'held' | 'owed';
	/**
	 * What was bought of the missiles still in this pilot's bay (#1688), for a
	 * death to take. Found ones are fired first. Absent: none.
	 */
	readonly loaded?: BayLoad;
}

/** Missiles in a bay: which kind, and how many ticks of the bar. */
export interface BayLoad {
	readonly kind: 'salvo' | 'dumbfire';
	readonly level: number;
}

export function createWallet(): Wallet {
	return { dolls: 0, levels: NO_LEVELS };
}

/** Protoculture picked up: `n` more in the wallet. */
export function earnDoll(w: Wallet, n = 1): Wallet {
	return { ...w, dolls: w.dolls + n };
}

/** How many levels an upgrade line has (3). */
export const maxLevel = (item: Upgrade, t: EconomyTuning = ECONOMY): number =>
	t.levels[item].length;

/** The line's level now. */
export const levelOf = (w: Wallet | null | undefined, item: Upgrade): number =>
	w?.levels[item] ?? 0;

/** The line is bought out: shown as maxed, charges nothing, sells nothing. */
export const maxed = (w: Wallet, item: Upgrade, t: EconomyTuning = ECONOMY): boolean =>
	levelOf(w, item) >= maxLevel(item, t);

/**
 * What buying `item` costs now: an upgrade's next level, a supply's flat
 * price, the beacon nothing while one is owed (#1822 review 3). Null for a
 * maxed line.
 */
export function priceOf(w: Wallet, item: StoreItem, t: EconomyTuning = ECONOMY): number | null {
	if (isUpgrade(item)) return t.levels[item][levelOf(w, item)] ?? null;
	if (item === 'beacon' && w.beacon === 'owed') return 0;
	return t.prices[item];
}

export function canAfford(w: Wallet, item: StoreItem, t: EconomyTuning = ECONOMY): boolean {
	const price = priceOf(w, item, t);
	return price !== null && w.dolls >= price;
}

/** `item` paid for: its price out of the wallet, an upgrade a level up. Null if short or maxed. */
export function pay(w: Wallet, item: StoreItem, t: EconomyTuning = ECONOMY): Wallet | null {
	const price = priceOf(w, item, t);
	if (price === null || w.dolls < price) return null;
	const dolls = w.dolls - price;
	if (isUpgrade(item)) return { ...w, dolls, levels: { ...w.levels, [item]: w.levels[item] + 1 } };
	if (item === 'beacon') return { ...w, dolls, beacon: 'held' };
	return { ...w, dolls };
}

/** `w` with `level` ticks of `kind` as the bought part of the bay; none leaves no field. */
function withLoaded(w: Wallet, kind: BayLoad['kind'], level: number): Wallet {
	if (level > 0) return { ...w, loaded: { kind, level } };
	const out = { ...w };
	delete (out as { loaded?: BayLoad }).loaded;
	return out;
}

/** How much of `bay` was bought (#1688): never more than is in it, and none of another kind. */
const boughtIn = (w: Wallet, bay: BayLoad): number =>
	w.loaded?.kind === bay.kind ? Math.min(w.loaded.level, bay.level) : 0;

/** A load bought (#1688): what it added to the bay, `before` to `after`, is bought. */
export function loadBought(w: Wallet, before: BayLoad, after: BayLoad): Wallet {
	const had = before.kind === after.kind ? before.level - boughtIn(w, before) : 0;
	return withLoaded(w, after.kind, after.level - had);
}

/** The bought missiles still in `bay`, kept up each step (#1688): those fired or swapped out are gone. */
export function loadKept(w: Wallet, bay: BayLoad): Wallet {
	if (!w.loaded || boughtIn(w, bay) === w.loaded.level) return w;
	return withLoaded(w, bay.kind, boughtIn(w, bay));
}

// ---------------------------------------------------------------- what the levels do

/** Rounds a minute's share of the canon rate (1, 1.2, 1.4, 1.6). */
export const rateScale = (w: Wallet | null | undefined, t: EconomyTuning = ECONOMY): number =>
	1 + t.ratePerLevel * levelOf(w, 'rate');

/** Ticks the capacity upgrade adds to the gun pod's meter (0, 3, 6, 9). */
export const capacityTicks = (w: Wallet | null | undefined, t: EconomyTuning = ECONOMY): number =>
	t.capacityTicks * levelOf(w, 'capacity');

/**
 * The pilot's capacity ticks on whatever gun pod they have (#1981): the one
 * source of the upgrade, read as core/meters `gunBar`'s `extra`. None
 * without the economy (space).
 */
export const podTicks = (
	w: Wallet | null | undefined,
	t: EconomyTuning | null | undefined
): number => (t ? capacityTicks(w, t) : 0);

/** Each round's damage share (1, 1.25, 1.5, 1.75). */
export const damageScale = (w: Wallet | null | undefined, t: EconomyTuning = ECONOMY): number =>
	1 + t.damagePerLevel * levelOf(w, 'damage');

/** Hull hits armour plating adds under the shield (0 to 3). */
export const armourHits = (w: Wallet | null | undefined, t: EconomyTuning = ECONOMY): number =>
	t.armourHits * levelOf(w, 'armour');

/**
 * The gun pod's refill, scaled with its meter (#1822 review 1): empty to full
 * takes the same time at every capacity level, so a bigger meter never
 * lengthens the overheat lock (#799). `base` is the meter's base ticks.
 */
export const refillScale = (
	w: Wallet | null | undefined,
	base: number,
	t: EconomyTuning = ECONOMY
): number => (base > 0 ? (base + capacityTicks(w, t)) / base : 1);

// ---------------------------------------------------------------- death and joining

/**
 * The wallet after a death (#1822, David's answer to review question 3).
 * Single player (`seated` 1): every upgrade level goes, as #1616 settled.
 * Co-op: one level of each line, a line at 0 staying at 0. The Protoculture
 * stays either way (#1688). The claim on a bought beacon goes, and so do the
 * bought missiles: `bayAfterDeath` is the bay without them.
 */
export function afterDeath(w: Wallet, seated: number): Wallet {
	const levels =
		seated > 1
			? (Object.fromEntries(UPGRADES.map((u) => [u, Math.max(0, w.levels[u] - 1)])) as Levels)
			: NO_LEVELS;
	return { dolls: w.dolls, levels };
}

/**
 * The bay a pilot comes back with (#1688), having died with `bay`: what they
 * found, not what they bought. Never more than they died with, whatever
 * machine it is: dying is no way to restock.
 */
export function bayAfterDeath(w: Wallet, bay: BayLoad): BayLoad {
	return { kind: bay.kind, level: bay.level - boughtIn(w, bay) };
}

/** Protoculture spent on a wallet's upgrade levels so far. */
export function spentOnUpgrades(w: Wallet, t: EconomyTuning = ECONOMY): number {
	let sum = 0;
	for (const u of UPGRADES) for (let k = 0; k < w.levels[u]; k++) sum += t.levels[u][k] ?? 0;
	return sum;
}

/**
 * A late joiner's wallet in co-op (#1822, review question 3, option 1): the
 * upgrade levels of whichever living player has spent least on upgrades, and
 * that player's Protoculture, rounded down. With nobody else alive, nothing,
 * as a first-wave player starts.
 */
export function joinerWallet(living: readonly Wallet[], t: EconomyTuning = ECONOMY): Wallet {
	let poorest: Wallet | null = null;
	for (const w of living)
		if (!poorest || spentOnUpgrades(w, t) < spentOnUpgrades(poorest, t)) poorest = w;
	if (!poorest) return createWallet();
	return { dolls: Math.floor(poorest.dolls), levels: { ...poorest.levels } };
}

// ---------------------------------------------------------------- the list's words

/**
 * A store line's state as the list shows it (#1822 review 7): an upgrade's
 * level out of its levels and its next price ("Damage 2/3, next 14"), or
 * "Maxed"; a supply's flat price.
 */
export interface StoreLine {
	readonly item: StoreItem;
	/** An upgrade's level now and its levels; null for a supply. */
	readonly level: { readonly now: number; readonly of: number } | null;
	/** What it costs now; null when maxed. */
	readonly price: number | null;
	/** The other missile kind it would replace in the bay (#1822 review 4), else null. */
	readonly replaces: 'swarm' | 'rockets' | null;
}

export function storeLine(
	w: Wallet,
	item: StoreItem,
	bay: { readonly kind: 'salvo' | 'dumbfire'; readonly level: number } | null,
	t: EconomyTuning = ECONOMY
): StoreLine {
	const level = isUpgrade(item) ? { now: levelOf(w, item), of: maxLevel(item, t) } : null;
	// Buying the other kind empties the bay of what it holds (core/meters loadBay).
	const replaces =
		bay && bay.level > 0
			? item === 'swarm' && bay.kind === 'dumbfire'
				? 'rockets'
				: item === 'rockets' && bay.kind === 'salvo'
					? 'swarm'
					: null
			: null;
	return { item, level, price: priceOf(w, item, t), replaces };
}

// ---------------------------------------------------------------- the countdown

/** Whole seconds left on the countdown, rounded up: 45 at its start, 1 in its last second. */
/** Whether the single-player countdown pauses in the depot store (#2177): `?storepause=off` (`sim`) is the kill switch. */
export function pickStorePause(search: string): boolean {
	return new URLSearchParams(search).get('storepause') !== 'off';
}

export function secondsLeft(
	phaseMs: number,
	t: Pick<EconomyTuning, 'countdownMs'> = ECONOMY
): number {
	return Math.max(0, Math.ceil((t.countdownMs - phaseMs) / 1000));
}

/** "0:45": the countdown as the HUD shows it. */
export function clockText(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
