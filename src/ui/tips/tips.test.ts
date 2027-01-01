// The loading screens' tips (#4108): the list's own rules, which comes next, and the line on the page.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { biomeName } from '../../core/biomeCard/card';
import { BIOMES } from '../../core/city/pick';
import { createBiomeCardView, SLOW_MS } from '../biomeCard';
import { createJoinCover } from '../mp/joinCover';
import { createTipDeck, TIPS_KEY } from './deck';
import { TIPS, type Tip } from './tips';
import { showTitleTip } from './titleTip';
import { createTipLine, pickTips, READ_MS, SWAP_MS, TIP_KEY, TIP_MS } from './tipLine';

function memory(kept: Record<string, string> = {}) {
	return {
		kept,
		getItem: (k: string) => kept[k] ?? null,
		setItem: (k: string, v: string) => void (kept[k] = v),
		removeItem: (k: string) => void delete kept[k]
	};
}
const blocked = {
	getItem: () => {
		throw new Error('SecurityError');
	},
	setItem: () => {
		throw new Error('SecurityError');
	}
};
const idsOf = (place: string) => TIPS.filter((t) => t.place === place).map((t) => t.id);

describe('the list (#4108)', () => {
	it('has an id of its own for each, a few for every place, short and in plain type', () => {
		expect(new Set(TIPS.map((t) => t.id)).size).toBe(TIPS.length);
		for (const place of BIOMES) {
			expect(idsOf(place).length).toBeGreaterThan(3);
			expect(idsOf(place).length).toBeLessThanOrEqual(12);
		}
		for (const { id, words } of TIPS) {
			expect(words.length, id).toBeLessThanOrEqual(90);
			expect(words, id).toMatch(/[.!]$/);
			expect(words, `${id}: a straight quote`).not.toMatch(/['"]/);
			// Decision 0025: the names on screen.
			expect(words, id).not.toMatch(/Veritech|Macross|dolls?\b|\bkey\b|button/i);
		}
	});

	it('keeps what would give Earth’s opening away for a second visit (#2734, #3830)', () => {
		const early = TIPS.filter((t) => t.place === 'earth' && !t.secondVisit);
		for (const { id, words } of early) expect(words, id).not.toMatch(/engine|draw the Invid|chase/);
		expect(TIPS.filter((t) => t.secondVisit).map((t) => t.id)).toEqual(['E8', 'E9', 'E10']);
	});
});

describe('which comes next (#4108)', () => {
	/** `loads` loads of `place`, `each` tips read in every one, a new page each time. */
	function loads(place: (typeof BIOMES)[number], count: number, each: number, store = memory()) {
		return Array.from({ length: count }, () => {
			const deck = createTipDeck(store);
			let last: Tip | null = null;
			const seen: string[] = [];
			for (let k = 0; k < each; k++) {
				last = deck.next(place, last)!;
				deck.read(last);
				seen.push(last.id);
			}
			deck.loaded(place);
			return seen;
		});
	}

	it('goes in order over the loads, every one before any repeats, then round again', () => {
		expect(loads('city', 9, 1).flat()).toEqual([...idsOf('city'), 'C1']);
		expect(loads('city', 4, 3).flat()).toEqual([...idsOf('city'), 'C1', 'C2', 'C3', 'C4']);
		expect(loads('space', 1, 6).flat()).toEqual([...idsOf('space'), 'S1']);
	});

	it('never shows a second-visit tip on the first load of a place, and does after', () => {
		const late = TIPS.filter((t) => t.secondVisit).map((t) => t.id);
		const [first, second, third] = loads('earth', 3, 5);
		expect([...first!, ...second!].slice(0, 7)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7']);
		expect([...first!, ...second!, ...third!].slice(0, 11)).toEqual(idsOf('earth'));
		// However long that first load is.
		const long = loads('earth', 2, 30);
		expect(long[0]!.filter((id) => late.includes(id))).toEqual([]);
		expect(long[1]).toEqual(expect.arrayContaining(late));
	});

	it('one cut off before it was read comes first next time', () => {
		const store = memory();
		const deck = createTipDeck(store);
		const one = deck.next('city')!;
		deck.read(one);
		expect(deck.next('city', one)!.id).toBe('C2');
		expect(createTipDeck(store).next('city')!.id).toBe('C2');
	});

	it('starts anywhere where storage is blocked, and still goes round them all', () => {
		for (const store of [null, blocked]) {
			const deck = createTipDeck(store, TIPS, () => 0.5);
			const seen: Tip[] = [];
			for (let k = 0; k < 8; k++) seen.push(deck.next('city', seen.at(-1) ?? null)!);
			expect(seen[0]!.id).toBe('C5');
			expect(new Set(seen).size).toBe(8);
			deck.read(seen[0]!);
			deck.loaded('city');
		}
	});

	it('starts over on a damaged value, and passes over a tip that has gone', () => {
		for (const bad of ['{nope', 'null', '7', '{"city":7}', '{"city":{"shown":3}}'])
			expect(createTipDeck(memory({ [TIPS_KEY]: bad })).next('city')!.id, bad).toBe('C1');
		const old = memory({ [TIPS_KEY]: '{"city":{"shown":["GONE","C1"],"been":true}}' });
		expect(createTipDeck(old).next('city')!.id).toBe('C2');
	});
});

/** `#tip` and the card, as much of them as the code touches, on a clock of the test's own. */
function page({ search = '', store = memory(), tab = memory(), first = '', still = false } = {}) {
	const classes = new Set<string>();
	const said: string[] = [];
	let words = first;
	const line = {
		get textContent() {
			return words;
		},
		set textContent(now: string) {
			said.push((words = now));
		},
		classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) }
	};
	const root = { firstElementChild: line, style: {} as Record<string, string> };
	let away = false;
	/** Wall time lost to a freeze: the clock moves and no beat comes. */
	let frozen = 0;
	const tips = createTipLine(
		{
			root: root as never,
			local: store,
			session: tab,
			still: () => still,
			away: () => away,
			now: () => Date.now() + frozen
		},
		search
	);
	const kids: Record<string, { textContent: string; hidden: boolean }> = {};
	const card = {
		hidden: true,
		style: {} as Record<string, string>,
		querySelector: (s: string) => (kids[s] ??= { textContent: '', hidden: true })
	};
	const view = createBiomeCardView(card as never, biomeName('space'), tips);
	return {
		tips,
		view,
		root,
		classes,
		store,
		tab,
		said,
		now: () => TIPS.find((t) => t.words === words)?.id ?? words,
		freeze: (ms: number) => (frozen += ms),
		leave: (on: boolean) => (away = on)
	};
}

describe('the line on the page (#4108)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());
	const wait = (ms: number) => vi.advanceTimersByTime(ms);

	it('is up in the first frame of black, and changes about every seven seconds', () => {
		const p = page();
		p.tips.cover('city', 1);
		expect(p.now()).toBe('C1');
		wait(TIP_MS - 200);
		expect(p.now()).toBe('C1');
		wait(200 + SWAP_MS);
		expect(p.now()).toBe('C2');
		wait(TIP_MS);
		expect(p.now()).toBe('C3');
	});

	it('goes with the black, wherever it had got to, and is gone with it', () => {
		const p = page();
		p.tips.cover('city', 1);
		wait(5000);
		p.tips.cover('city', 0.5);
		expect([p.now(), p.root.style['opacity']]).toEqual(['C1', '0.5']);
		wait(10_000);
		expect(p.now(), 'none comes in on the way out').toBe('C1');
		p.tips.cover('city', 0);
		expect(p.now()).toBe('');
		expect(vi.getTimerCount()).toBe(0);
		expect(p.tab.kept).toEqual({});
	});

	it('one up under four seconds comes first in the next load, one up for longer does not', () => {
		const store = memory();
		const load = (ms: number) => {
			const p = page({ store });
			p.tips.cover('city', 1);
			const id = p.now();
			wait(ms);
			p.tips.cover('city', 0);
			return id;
		};
		expect([load(READ_MS - 500), load(READ_MS + 500), load(100)]).toEqual(['C1', 'C1', 'C2']);
	});

	it('a freeze never skips one, nor does a tab in the background', () => {
		const p = page();
		p.tips.cover('city', 1);
		wait(6000);
		p.freeze(60_000);
		wait(100);
		expect(p.now()).toBe('C1');
		wait(600 + SWAP_MS);
		expect(p.now()).toBe('C2');
		p.leave(true);
		wait(60_000);
		p.leave(false);
		wait(1000);
		expect(p.now()).toBe('C2');
	});

	it('fades in steps, and only swaps with motion turned down, at the same pace', () => {
		const p = page();
		p.tips.cover('city', 1);
		expect(p.classes.has('swap')).toBe(false);
		wait(TIP_MS);
		expect([p.classes.has('swap'), p.now()]).toEqual([true, 'C1']);
		wait(SWAP_MS);
		expect([p.classes.has('swap'), p.now()]).toEqual([false, 'C2']);
		const q = page({ still: true });
		q.tips.cover('city', 1);
		wait(TIP_MS);
		expect([q.classes.has('swap'), q.now()]).toEqual([false, 'C2']);
	});

	it('is said once each, so a screen reader reads each once', () => {
		const p = page();
		for (let k = 0; k < 160; k++) {
			p.tips.cover('city', 1);
			wait(100);
		}
		expect(p.said).toEqual(
			TIPS.filter((t) => t.place === 'city')
				.slice(0, 3)
				.map((t) => t.words)
		);
	});

	it('?tips=off shows none, and an id holds that one still', () => {
		expect(pickTips('')).toBe('on');
		expect(pickTips('?tips=nonsense')).toBe('on');
		for (const word of ['off', '0', 'false']) expect(pickTips(`?tips=${word}`)).toBe('off');
		const off = page({ search: '?tips=off', first: 'left over' });
		off.tips.cover('city', 1);
		expect(off.now()).toBe('');
		const held = page({ search: '?tips=e4' });
		held.tips.cover('city', 1);
		wait(60_000);
		expect(held.now()).toBe('E4');
		expect(held.store.kept).toEqual({});
	});

	it('goes when the load fails, and the place does not count as visited', () => {
		const p = page();
		p.tips.cover('earth', 1);
		wait(5000);
		p.tips.clear();
		wait(20_000);
		expect(p.now()).toBe('');
		expect(createTipDeck(p.store).next('earth')!.id).toBe('E2');
		expect(p.store.kept[TIPS_KEY]).toContain('"been":false');
	});

	describe('under the card', () => {
		it('space has one only once it says it is still loading; the city and Earth at once', () => {
			const p = page();
			p.view.show(1, 0);
			p.view.show(1, SLOW_MS - 1);
			expect(p.now()).toBe('');
			p.view.show(1, SLOW_MS);
			expect(p.now()).toBe('S1');
			p.view.show(0, 0);
			for (const [place, id] of [
				['city', 'C1'],
				['earth', 'E1']
			] as const) {
				p.view.name(biomeName(place));
				p.view.show(1, 0);
				expect(p.now()).toBe(id);
				p.view.show(0, 0);
				expect(p.now()).toBe('');
			}
		});

		it('stays up from the doors’ black into the card, whose own wait starts again', () => {
			const p = page();
			p.view.name(biomeName('city'));
			p.view.show(1, 5000);
			wait(2000);
			p.view.show(1, 0);
			expect(p.now()).toBe('C1');
			wait(TIP_MS - 2000 + SWAP_MS);
			expect(p.now(), 'one count over both').toBe('C2');
			expect(p.said).not.toContain('');
		});

		it('a friend’s world has the city’s from the click', () => {
			const p = page();
			const join = createJoinCover(p.view, biomeName('city'), biomeName('space'));
			join.raise();
			expect(p.now()).toBe('C1');
			join.lower();
			expect(p.now()).toBe('');
		});
	});

	describe('Continue to next level (#2907)', () => {
		const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf-8');
		const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
			.map((m) => m[1]!)
			.find((c) => c.includes(TIP_KEY))!;
		/** What the next page's first paint says, its card's own script run. */
		const paint = (session: Record<string, string>) => {
			const span = { textContent: '' };
			const el = { textContent: '', hidden: true };
			new Function('document', 'sessionStorage', code)(
				{
					getElementById: (id: string) =>
						id === 'tip' ? { firstElementChild: span } : { ...el, querySelector: () => el }
				},
				memory(session)
			);
			return span.textContent;
		};

		it('the same tip stays put through the reload, and is not said again', () => {
			const store = memory();
			const tab = memory({ 'robotech.continue': '{}' });
			const before = page({ store, tab });
			before.view.name(biomeName('earth'));
			before.view.show(1, SLOW_MS);
			expect(before.now()).toBe('E1');
			const first = paint(tab.kept);
			expect(first).toBe(TIPS.find((t) => t.id === 'E1')!.words);
			const after = page({ store, tab, first });
			after.tips.cover('earth', 1);
			expect([after.now(), after.said.filter((w) => w !== first)]).toEqual(['E1', []]);
			wait(TIP_MS + SWAP_MS);
			expect(after.now()).toBe('E2');
		});

		it('no other first paint has one', () => {
			expect(paint({ [TIP_KEY]: 'stale' })).toBe('');
			expect(paint({ 'robotech.continue': '{}' })).toBe('');
		});
	});
});

describe('the title’s one tip (#4202)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	/** One load of the title, `ms` long. */
	function load(store = memory(), search = '', ms = 60_000) {
		const said: string[] = [];
		const line = {
			words: '',
			get textContent() {
				return this.words;
			},
			set textContent(now: string) {
				said.push((this.words = now));
			},
			classList: { toggle: () => false }
		};
		const classes = new Set<string>();
		const root = {
			firstElementChild: line,
			style: {},
			parentElement: {
				classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) }
			}
		};
		const page = {
			root: root as never,
			local: store,
			still: () => false,
			away: () => false,
			now: () => Date.now()
		};
		const deck = createTipDeck(store);
		const tip = showTitleTip(page, search, deck);
		const first = line.words;
		const tipped = classes.has('tipped');
		vi.advanceTimersByTime(ms);
		return { tip, deck, first, tipped, said, classes, words: () => line.words };
	}
	const idOf = (words: string) => TIPS.find((t) => t.words === words)?.id;

	it('is only ever a space tip, one a load however long, and the next load’s is the next', () => {
		const store = memory({ [TIPS_KEY]: '{"city":{"shown":["C1"],"been":true}}' });
		const seen = Array.from({ length: 6 }, () => {
			const one = load(store);
			expect(one.said).toEqual([one.first]);
			one.tip.ready();
			return idOf(one.first);
		});
		expect(seen).toEqual([...idsOf('space'), 'S1']);
		for (const other of ['?tips=c2', '?tips=e4'])
			expect(idsOf('space')).toContain(idOf(load(memory(), other).first));
		expect(idOf(load(memory(), '?tips=s4').first)).toBe('S4');
	});

	it('is up at once, and goes with the launch prompt or a failed load, its clock with it', () => {
		for (const how of ['ready', 'clear'] as const) {
			const one = load();
			expect(one.tipped).toBe(true);
			one.tip[how]();
			expect([one.words(), one.classes.size, vi.getTimerCount()]).toEqual(['', 0, 0]);
		}
	});

	it('space’s slow card goes on from it, on the same deck', () => {
		const one = load();
		one.tip.ready();
		expect(one.deck.next('space')!.id).toBe('S2');
	});

	it('?tips=off shows none', () => {
		const one = load(memory(), '?tips=off');
		expect([one.first, one.tipped]).toEqual(['', false]);
	});
});

describe('main.ts and the page wire it (#4108)', () => {
	const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf-8');
	const main = read('../../main.ts');

	it('with no title the city’s and Earth’s are up from the loading line on, and never space’s', () => {
		expect(main).toMatch(
			/if \(biome !== 'space' && !introEnabled\(search\)\) tips\.cover\(biome, 1\)/
		);
	});

	it('goes when a load fails, and when there is no card to take it down', () => {
		expect(main.slice(main.indexOf('function failLoad')).slice(0, 200)).toContain('tips.clear()');
		expect(main).toMatch(
			/if \(cardOn\) void awaitBiome[^\n]*\n[^\n]*\nelse cardView\.show\(0, 0\);/
		);
	});

	it('shows while the world is covered', () => {
		expect(read('../intro.css')).toMatch(/body\[data-covered\] main > :not\([^)]*#tip/);
	});

	it('the title’s own is under its bar, up before the models load, gone before the prompt (#4202)', () => {
		const html = read('../../../index.html');
		const title = html.slice(html.indexOf('id="intro"'), html.indexOf('</section>'));
		const at = title.indexOf('<p class="intro-tip" role="status"><span></span></p>');
		expect(at).toBeGreaterThan(title.indexOf('class="intro-progress"'));
		expect(main.indexOf('? showTitleTip(')).toBeLessThan(main.indexOf('function failLoad'));
		expect(main).toMatch(/titleTip\?\.ready\(\);\s*overlay\?\.ready\(\);/);
		const fail = main.slice(main.indexOf('function failLoad')).slice(0, 200);
		expect(fail).toContain('titleTip?.clear()');
	});

	it('the title’s takes no room, so nothing moves as it comes or goes (#4202)', () => {
		const css = read('../intro.css');
		expect(css).toMatch(/#intro \{[^}]*gap: var\(--ui-space-2\);/);
		expect(css).toMatch(
			/\.intro-tip \{[^}]*height: 0;\s*margin: calc\(-1 \* var\(--ui-space-2\)\) 0 0;/
		);
	});
});
