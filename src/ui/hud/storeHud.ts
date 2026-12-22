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
 * chips (#1686 B, centred by David's verdict, #1723), behind Options >
 * Experimental > Endless economy. The money the player sees is Protoculture
 * (David, #1723): the pickups in the city are still dolls, each one worth one.
 */
import type { InputDevice } from '../../core/input/intent';
import { KEYS, PAD, keyName, padCap } from '../../core/input/bindings';
import { clockText, STORE_ITEMS, type StoreItem } from '../../core/economy/economy';
import type { StoreRefusal } from '../../core/run';

/** Each item's word on its chip. */
export const ITEM_WORDS: Readonly<Record<StoreItem, string>> = {
	beacon: 'Targeting beacon',
	swarm: 'Swarm Missiles',
	rockets: 'Heavy Rockets',
	max: 'Max upgrade'
};

export interface StoreChip {
	readonly item: StoreItem;
	readonly word: string;
	/** The cap's glyph, or null on touch. */
	readonly key: string | null;
	readonly price: number;
	/** Can't now: too little Protoculture, or nowhere to put it. Dimmed, a press does nothing. */
	readonly dim: boolean;
	/** Why not, for the chip's title: null when it can. */
	readonly why: StoreRefusal | null;
}

export interface StoreHudView {
	readonly dolls: number;
	/** Whole seconds to the next wave, or null with no countdown on. */
	readonly left: number | null;
	/** The Ready chip's glyph, or null on touch. */
	readonly readyKey: string | null;
	/** The store's chips at a depot in the countdown, else null. */
	readonly store: readonly StoreChip[] | null;
}

/**
 * The store keys' glyphs (core/input/bindings): 1 to 4 (KEYS.buy), the pad's
 * d-pad arrows (PAD.buy, #1687); none on touch.
 */
export function storeKey(index: number, device: InputDevice): string | null {
	if (device === 'touch') return null;
	if (device === 'gamepad') return padCap(PAD.buy[index]!);
	return keyName(KEYS.buy[index]!);
}

/** The Ready chip's glyph: N (KEYS.ready), the pad's Back (PAD.ready, #1687); none on touch. */
export function readyKey(device: InputDevice): string | null {
	if (device === 'touch') return null;
	return device === 'gamepad' ? padCap(PAD.ready[0]) : keyName(KEYS.ready[0]);
}

/** The store's chips, in STORE_ITEMS order. */
export function storeChips(
	prices: Readonly<Record<StoreItem, number>>,
	refusal: (item: StoreItem) => StoreRefusal | null,
	device: InputDevice
): StoreChip[] {
	return STORE_ITEMS.map((item, i) => {
		const why = refusal(item);
		return {
			item,
			word: ITEM_WORDS[item],
			key: storeKey(i, device),
			price: prices[item],
			dim: why !== null,
			why
		};
	});
}

/** "Next wave 0:45". */
export function countdownText(left: number): string {
	return `Next wave ${clockText(left)}`;
}

const WHY: Record<StoreRefusal, string> = {
	short: 'Not enough Protoculture',
	full: 'Nothing to put it in',
	closed: 'The store is closed'
};

export function createStoreHud(
	parent: HTMLElement,
	presses: { buy(item: StoreItem): void; ready(): void }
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
	store.setAttribute('aria-label', 'Depot store');
	const title = document.createElement('p');
	title.className = 'title';
	title.textContent = 'U.N. Spacy depot';
	// The count again, shown only on an upright screen, where the wallet's own line hides (style.css).
	const held = document.createElement('span');
	held.className = 'held';
	title.append(held);
	const chips = STORE_ITEMS.map((item) => {
		const chip = chipButton();
		const price = document.createElement('span');
		price.className = 'price';
		chip.button.append(price);
		chip.button.dataset['item'] = item;
		chip.button.addEventListener('click', () => presses.buy(item));
		return { ...chip, price };
	});
	store.append(title, ...chips.map((c) => c.button));
	root.append(wallet, countdown, store);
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
			walletCount.textContent = String(view.dolls);
			countdown.hidden = view.left === null;
			if (view.left !== null) clock.textContent = countdownText(view.left);
			setKey(ready.cap, view.readyKey);
			store.hidden = !view.store;
			root.dataset['store'] = view.store ? 'open' : 'shut';
			held.textContent = ` · ${view.dolls} Protoculture`;
			view.store?.forEach((c, i) => {
				const chip = chips[i]!;
				setKey(chip.cap, c.key);
				chip.word.textContent = c.word;
				chip.price.textContent = String(c.price);
				chip.button.classList.toggle('dim', c.dim);
				chip.button.setAttribute('aria-disabled', String(c.dim));
				chip.button.title = c.why ? WHY[c.why] : `${c.word}: ${c.price} Protoculture`;
			});
			document.body.dataset['economy'] =
				`${view.dolls}:${view.left ?? '-'}:${view.store ? 'store' : '-'}`;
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
