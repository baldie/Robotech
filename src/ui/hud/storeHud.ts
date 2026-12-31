/**
 * The endless-waves economy on the HUD (#1616): the wallet's count, the
 * countdown between waves with its Ready chip, and, at a depot in the
 * countdown, the store's chips: one per item, its key in the cap (none on
 * touch, where the chip is the button), its word and its price.
 *
 * View only: it reads the run (`wallet`, core/run `countdownLeft`,
 * `storeNow`, `storeRefusal`) and its chips press the same input calls as the
 * keys, so every buy still reaches the run as one of `PRESSES`.
 *
 * The store is a list in the middle of the screen, clear of the centre's Use
 * chips (#1686 B, centred by David's verdict, #1723), on for everyone
 * (#1777 A). The money the player sees is Protoculture
 * (David, #1723): the pickups in the city are still dolls, worth 2 or 4 (#1822).
 *
 * Seven lines since #1822: the two missile loads, the beacon, and four
 * upgrade lines showing their level and next price ("Damage 2/3, next 14"),
 * or Maxed. A missile load that would replace the bay's other kind says so.
 */
import type { InputDevice } from '../../core/input/intent';
import { KEYS, PAD, keyName, padCap } from '../../core/input/bindings';
import {
	clockText,
	ECONOMY,
	STORE_ITEMS,
	TRUCK_ITEMS,
	storeLine,
	type EconomyTuning,
	type Goods,
	type StoreItem,
	type TruckItem,
	type Wallet
} from '../../core/economy/economy';
import type { TruckLine } from '../../core/earth/truckStep';
import type { StoreRefusal } from '../../core/run';

/** Each item's word on its chip. */
export const ITEM_WORDS: Readonly<Record<StoreItem, string>> = {
	swarm: 'Swarm Missiles',
	rockets: 'Heavy Rockets',
	beacon: 'Targeting beacon',
	rate: 'Rate of fire',
	capacity: 'Gun capacity',
	damage: 'Damage',
	armour: 'Armour plating'
};

/** The bay's load a missile buy would replace (#1822 review 4), as its line says before you pay. */
const LOAD_WORDS = { swarm: 'Swarm', rockets: 'Rockets' } as const;

export interface StoreChip {
	readonly item: Goods;
	readonly word: string;
	/** The cap's glyph, or null on touch (and, on a pad, on every line but the cursor's). */
	readonly key: string | null;
	/** What it costs now: a number, "Free" for an owed beacon, null when maxed. */
	readonly price: number | null;
	/** An upgrade's "2/3" (#1822 review 7); null for a supply. */
	readonly level: string | null;
	/** A line under the word: "Replaces your Swarm load" (#1822 review 4), "Yours, waiting" for an owed beacon. */
	readonly note: string | null;
	/** Can't now: too little Protoculture, nowhere to put it, or maxed. Dimmed, a press does nothing. */
	readonly dim: boolean;
	/** Why not, for the chip's title: null when it can. */
	readonly why: StoreRefusal | null;
	/** The pad's cursor is on this line (#1822). */
	readonly cursor: boolean;
}

export interface StoreHudView {
	/** The wallet's; null on Earth (#2903), where a truck is paid in `scrap`. */
	readonly dolls: number | null;
	/** What the pilot has to spend at a truck (#3438). Absent at a depot. */
	readonly scrap?: number;
	/** Whole seconds to the next wave, or null with no countdown on. */
	readonly left: number | null;
	/** The Ready chip's glyph, or null on touch. */
	readonly readyKey: string | null;
	/** The store's chips at a depot in the countdown, else null. */
	readonly store: readonly StoreChip[] | null;
	/** Near a truck while a wave is on (#4165): the shop is shut, say so. */
	readonly shut?: boolean;
}

/** The hint beside a shut truck (#4165). */
export const SHUT_HINT = 'Come back between waves.';

/**
 * The store keys' glyphs (core/input/bindings): 1 to 7 (KEYS.buy); on a pad
 * (#1822) only the cursor's line shows the d-pad's right (PAD.buy), which
 * buys it; none on touch.
 */
export function storeKey(index: number, device: InputDevice, cursor = -1): string | null {
	if (device === 'touch') return null;
	if (device === 'gamepad') return index === cursor ? padCap(PAD.buy[0]) : null;
	return keyName(KEYS.buy[index]!);
}

/** The Ready chip's glyph: N (KEYS.ready), the pad's Back (PAD.ready, #1687); none on touch. */
export function readyKey(device: InputDevice): string | null {
	if (device === 'touch') return null;
	return device === 'gamepad' ? padCap(PAD.ready[0]) : keyName(KEYS.ready[0]);
}

/** The store's chips, in STORE_ITEMS order (#1822): each line's level, next price, or Maxed. */
export function storeChips(
	wallet: Wallet,
	bay: { readonly kind: 'salvo' | 'dumbfire'; readonly level: number } | null,
	refusal: (item: StoreItem) => StoreRefusal | null,
	device: InputDevice,
	cursor = 0,
	economy: EconomyTuning = ECONOMY
): StoreChip[] {
	return STORE_ITEMS.map((item, i) => {
		const why = refusal(item);
		const line = storeLine(wallet, item, bay, economy);
		const owed = item === 'beacon' && wallet.beacon === 'owed';
		return {
			item,
			word: ITEM_WORDS[item],
			key: storeKey(i, device, cursor),
			price: line.price,
			level: line.level ? `${line.level.now}/${line.level.of}` : null,
			note: line.replaces
				? `Replaces your ${LOAD_WORDS[line.replaces]} load`
				: owed
					? 'Yours, waiting'
					: null,
			dim: why !== null,
			why,
			cursor: device === 'gamepad' && i === cursor
		};
	});
}

/** A truck's words on its chips (#2903, #3439). */
const TRUCK_WORDS: Readonly<Record<TruckItem, string>> = {
	tank: 'Bigger tank',
	blaster: 'Hand blaster',
	gun: 'Armour gun',
	missiles: 'Missiles',
	canister: 'Protoculture canister',
	mines: 'Two mines'
};

/** A truck's chips on Earth (#2903), the same look and keys as a depot's. */
export function truckChips(
	lines: readonly TruckLine[],
	refusal: (item: TruckItem) => StoreRefusal | null,
	device: InputDevice,
	cursor = 0
): StoreChip[] {
	return lines.map(({ item, level, price }, i) => {
		const why = refusal(item);
		return {
			item,
			word: TRUCK_WORDS[item],
			key: storeKey(i, device, cursor),
			price,
			level: level && `${level.now}/${level.of}`,
			note: null,
			dim: why !== null,
			why,
			cursor: device === 'gamepad' && i === cursor
		};
	});
}

/** A line's price as the list shows it (#1822): "Maxed", "Free", or the number (`next` for an upgrade). */
export function priceText(chip: Pick<StoreChip, 'price' | 'level'>): string {
	if (chip.price === null) return 'Maxed';
	if (chip.price === 0) return 'Free';
	return chip.level ? `next ${chip.price}` : String(chip.price);
}

/** "Next wave 0:45". */
export function countdownText(left: number): string {
	return `Next wave ${clockText(left)}`;
}

const WHY: Record<Exclude<StoreRefusal, 'short'>, string> = {
	full: 'Nothing to put it in',
	closed: 'The store is closed',
	maxed: 'Maxed'
};

/** What a list's prices are in: the pilot's scrap at a truck (#3438), else Protoculture. */
export function currencyOf(view: { readonly scrap?: number }): { word: string; short: string } {
	const word = view.scrap === undefined ? 'Protoculture' : 'scrap';
	return { word, short: `Not enough ${word}` };
}

export function createStoreHud(
	parent: HTMLElement,
	presses: { buy(item: Goods): void; ready(): void }
) {
	const root = document.createElement('div');
	root.id = 'economy';
	const wallet = document.createElement('p');
	wallet.className = 'wallet';
	wallet.setAttribute('aria-live', 'polite');
	const walletWord = document.createElement('span');
	walletWord.className = 'word';
	walletWord.textContent = 'Protoculture';
	const walletCount = document.createElement('b');
	wallet.append(walletWord, walletCount);
	const countdown = document.createElement('div');
	countdown.className = 'countdown';
	const clock = document.createElement('p');
	clock.className = 'clock';
	clock.setAttribute('role', 'timer');
	const ready = chipButton();
	ready.button.classList.add('ready');
	ready.word.textContent = 'Ready';
	ready.button.addEventListener('click', () => presses.ready());
	countdown.append(clock, ready.button);
	const store = document.createElement('div');
	store.className = 'store';
	store.setAttribute('role', 'group');
	const title = document.createElement('p');
	title.className = 'title';
	const place = document.createElement('span');
	// The count again, shown only on an upright screen, where the wallet's own line hides (style.css).
	const held = document.createElement('span');
	held.className = 'held';
	title.append(place, held);
	const chips = [...STORE_ITEMS, ...TRUCK_ITEMS].map((item) => {
		const chip = chipButton();
		const level = document.createElement('span');
		level.className = 'level';
		const note = document.createElement('span');
		note.className = 'note';
		chip.word.after(level);
		chip.button.append(note);
		const price = document.createElement('span');
		price.className = 'price';
		chip.button.append(price);
		chip.button.dataset['item'] = item;
		chip.button.addEventListener('click', () => presses.buy(item));
		return { ...chip, item, price, level, note };
	});
	store.append(title, ...chips.map((c) => c.button));
	const shut = document.createElement('p');
	shut.className = 'shut';
	shut.setAttribute('role', 'status');
	shut.textContent = SHUT_HINT;
	shut.hidden = true;
	root.append(wallet, countdown, store, shut);
	root.hidden = true;
	parent.append(root);
	let said = '';
	return {
		update(view: StoreHudView | null) {
			const next = view ? JSON.stringify(view) : '';
			if (next === said) return;
			said = next;
			root.hidden = !view;
			if (!view) return;
			const { word: money, short } = currencyOf(view);
			wallet.hidden = view.dolls === null;
			held.hidden = view.dolls === null && view.scrap === undefined;
			// The words after its numbers, and the count on every screen (theme.css).
			if (view.scrap === undefined) delete root.dataset['money'];
			else root.dataset['money'] = 'scrap';
			walletCount.textContent = String(view.dolls);
			place.textContent = view.dolls === null ? 'Supplies' : 'U.N. Spacy depot';
			store.setAttribute('aria-label', view.dolls === null ? 'Truck' : 'Depot store');
			countdown.hidden = view.left === null;
			if (view.left !== null) clock.textContent = countdownText(view.left);
			setKey(ready.cap, view.readyKey);
			store.hidden = !view.store;
			shut.hidden = !view.shut || !!view.store;
			root.dataset['store'] = view.store ? 'open' : 'shut';
			held.textContent = ` · ${view.scrap ?? view.dolls} ${money}`;
			for (const chip of chips) {
				const c = view.store?.find((line) => line.item === chip.item);
				chip.button.hidden = !c;
				if (!c) continue;
				setKey(chip.cap, c.key);
				chip.word.textContent = c.word;
				chip.level.hidden = c.level === null;
				chip.level.textContent = c.level ?? '';
				chip.note.hidden = c.note === null;
				chip.note.textContent = c.note ?? '';
				const price = priceText(c);
				chip.price.textContent = price;
				// "Protoculture" follows a number only (theme.css).
				chip.price.classList.toggle('word', c.price === null || c.price === 0);
				chip.button.classList.toggle('dim', c.dim);
				chip.button.classList.toggle('maxed', c.price === null);
				chip.button.classList.toggle('cursor', c.cursor);
				chip.button.setAttribute('aria-disabled', String(c.dim));
				const said = c.level ? `${c.word} ${c.level}` : c.word;
				const cost = c.price === null ? 'maxed' : `${price} ${money}`;
				const note = c.note ? `. ${c.note}` : '';
				chip.button.title =
					c.why && c.why !== 'maxed'
						? `${c.why === 'short' ? short : WHY[c.why]}${note}`
						: `${said}: ${cost}${note}`;
			}
			document.body.dataset['economy'] =
				`${view.dolls ?? '-'}:${view.left ?? '-'}:${view.store ? 'store' : '-'}`;
		}
	};
}

function chipButton() {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'chip';
	const cap = document.createElement('span');
	cap.className = 'cap';
	const word = document.createElement('span');
	word.className = 'say';
	button.append(cap, word);
	return { button, cap, word };
}

function setKey(cap: HTMLElement, key: string | null) {
	cap.hidden = key === null;
	if (key !== null && cap.textContent !== key) cap.textContent = key;
}
