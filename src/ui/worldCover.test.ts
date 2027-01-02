import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { arrivalCover, type Arrival } from '../core/arrival/arrival';
import { createArrivalFlow } from '../core/arrival/flow';
import {
	arrivalBlack,
	biomeName,
	cardCover,
	cardHolds,
	cardOnEntry,
	cardTuningOf,
	defaultCardTuning,
	loadingCovers,
	startCard,
	stepRunCard,
	type BiomeCard
} from '../core/biomeCard/card';
import { BIOMES } from '../core/city/pick';
import { CONTINUE_KEY, consumeContinue, continueSearch } from '../core/continue/continue';
import {
	createIntro,
	defaultIntroTuning,
	introEnabled,
	SKIP_INTRO_KEY,
	stepIntro
} from '../core/intro/launch';
import { STEP_MS } from '../core/loop';
import { START_BIOMES } from '../core/startBiome';
import { createBiomeCardView } from './biomeCard';
import { clearLeftoverTitle, createIntroOverlay } from './intro';
import { createJoinCover } from './mp/joinCover';
import { enterBehind } from './mp/enterWorld';
import { coveredBy, createWorldCover, type Covers } from './worldCover';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf-8');
const html = read('../../index.html');
const css = read('./intro.css');
const OPEN: Covers = { title: false, joining: false, loading: false, card: null, black: 0 };

/** As much of an element as the covers' own code touches. */
class El {
	dataset: Record<string, string> = {};
	style: Record<string, string> = {};
	textContent = '';
	hidden = false;
	firstElementChild = { style: {} as Record<string, string> };
	classes = new Set<string>();
	kids = new Map<string, El>();
	clicks = new Set<(e: unknown) => void>();
	classList = {
		add: (c: string) => void this.classes.add(c),
		toggle: (c: string, on?: boolean) => void (on ? this.classes.add(c) : this.classes.delete(c)),
		contains: (c: string) => this.classes.has(c)
	};
	querySelector(selector: string) {
		if (!this.kids.has(selector)) this.kids.set(selector, new El());
		return this.kids.get(selector)!;
	}
	setAttribute() {}
	toggleAttribute() {}
	focus() {}
	contains() {
		return false;
	}
	querySelectorAll() {
		return [];
	}
	addEventListener(type: string, l: (e: unknown) => void) {
		if (type === 'click') this.clicks.add(l);
	}
}

/**
 * The page as main.ts drives it: index.html's own first paint, then the real
 * title, card, join cover and arrival flow, a frame at a time. What the player
 * can see is read off those screens, never off the answer under test.
 */
function openPage(search: string, session: Record<string, string> = {}) {
	const body = new El();
	for (const [, key, value] of /<body([^>]*)>/.exec(html)![1]!.matchAll(/data-(\w+)="(\w+)"/g))
		body.dataset[key!] = value!;
	const intro = new El();
	const card = new El();
	card.hidden = true;
	let titled = true;
	intro.kids.set('.intro-progress', new El());
	const remove = () => (titled = false);
	const nodes: Record<string, unknown> = {
		intro: Object.assign(intro, { remove }),
		'biome-card': card,
		loading: new El()
	};
	const page = {
		body: Object.assign(body, {
			removeAttribute: (name: string) => delete body.dataset[name.replace('data-', '')]
		}),
		hidden: false,
		addEventListener: () => {},
		removeEventListener: () => {},
		getElementById: (id: string) => nodes[id] ?? null,
		querySelector: (selector: string) => (selector === '#intro' && titled ? intro : null)
	};
	const store = {
		getItem: (key: string) => session[key] ?? null,
		setItem: () => {},
		removeItem: () => {}
	};
	const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
	for (const code of scripts.filter((s) => s.includes('sessionStorage')))
		new Function('location', 'document', 'localStorage', 'sessionStorage', code)(
			{ search },
			page,
			{ getItem: () => null },
			store
		);
	vi.stubGlobal('document', page);
	vi.stubGlobal('window', { addEventListener: () => {} });

	const seen: { frame: number; why: string }[] = [];
	const wrong: string[] = [];
	const heard = [true, true];
	const view = createBiomeCardView(card as never, biomeName('space'));
	const joinCover = createJoinCover(view, biomeName('city'), biomeName('space'));
	const cover = createWorldCover(
		body,
		heard.map((_, i) => ({ cover: (on: boolean) => void (heard[i] = !on) }))
	);
	let frames = 0;
	let black = 0;
	/** Whether any of the world shows, by the screens over it. */
	const picture = () =>
		!(titled && !intro.classes.has('gone')) &&
		(card.hidden || Number(card.style['opacity'] ?? 1) < 1) &&
		black < 1;
	return {
		body,
		intro,
		page,
		session: store,
		view,
		joinCover,
		cover,
		heard,
		picture,
		wrong,
		get titled() {
			return titled;
		},
		/** The first paint, and every wait before the first frame: covered, by the page alone. */
		paint() {
			if (!body.dataset['covered']) wrong.push('the first paint is not covered');
			if (heard.some(Boolean)) wrong.push('sounds before the first frame');
		},
		/** One frame, as main.ts orders it: the screens drawn, then the one answer. */
		frame(now: Partial<Covers>, more: { cardOn?: boolean } = {}) {
			frames++;
			black = now.black ?? 0;
			if ((more.cardOn ?? true) && !joinCover.up)
				view.show(now.loading ? 1 : cardCover(now.card ?? null, cardTuningOf(now.card ?? null)), 0);
			// Without a card the doors' own black is over the load (ui/hud/ending).
			if (now.loading) black = 1;
			cover.frame({
				...OPEN,
				title: body.dataset['intro'] === 'title',
				joining: joinCover.up,
				...now
			});
			const shows = picture();
			seen.push({ frame: frames, why: body.dataset['covered'] ?? '' });
			const at = `frame ${frames}, the picture ${shows ? 'up' : 'covered'}`;
			if (shows === !!body.dataset['covered']) wrong.push(`${at}: buttons and HUD disagree`);
			for (const on of heard) if (on !== shows) wrong.push(`${at}: sounds disagree`);
			if (cover.on === shows) wrong.push(`${at}: hands and menu disagree`);
			return shows;
		}
	};
}
type Page = ReturnType<typeof openPage>;

interface Load {
	readonly name: string;
	/** Frames till the renderer says the biome is in; Infinity: never, and the card's cap lifts it. */
	readonly readyAt: number;
	readonly cut?: boolean;
}
const LOADS: readonly Load[] = [
	{ name: 'at once', readyAt: 0 },
	{ name: 'a slow phone', readyAt: 600 },
	{ name: 'never in: the limit', readyAt: Infinity },
	{ name: 'reduced motion', readyAt: 120, cut: true }
];
/** Past the card's own limit and its fade. */
const MOST = (defaultCardTuning.capMs / 1000 + 2) * 60;

/** A run's card from raised to gone; `from` is where it was raised. */
function rideCard(page: Page, load: Load, card: BiomeCard = startCard('start', load.cut)) {
	let shows = false;
	for (let f = 0; f < MOST && cardHolds(card); f++) {
		if (f >= load.readyAt) card = { ...card, shown: true };
		card = stepRunCard(card);
		shows = page.frame({ card });
	}
	expect(cardHolds(card), 'the card never let go').toBe(false);
	return shows;
}

/** Title, launch and deck, or straight in, as this page's own first paint has it. */
function start(page: Page, search: string, load: Load, cardOn: boolean) {
	page.paint();
	if (!introEnabled(search)) {
		clearLeftoverTitle(page.page as never);
		return cardOn ? rideCard(page, load) : page.frame({}, { cardOn });
	}
	let launched = false;
	const overlay = createIntroOverlay(() => (launched = true));
	overlay.ready();
	for (let f = 0; f < 5; f++) expect(page.frame({}, { cardOn })).toBe(false);
	page.intro.querySelector('#campaign').clicks.forEach((l) => l({ target: null }));
	expect(launched).toBe(true);
	let intro = createIntro();
	intro = stepIntro(intro, STEP_MS, overlay.consume(), defaultIntroTuning, 0);
	expect(intro.phase).toBe('deck');
	overlay.update(intro.phase, 'touch');
	return cardOn ? rideCard(page, load) : page.frame({}, { cardOn });
}

interface Way {
	readonly name: string;
	/** True when the world shows at the end. */
	go(load: Load): boolean | Promise<boolean>;
	readonly page: () => Page;
}

/** Every way into a world. The places come from the game's own lists: a new biome joins by itself. */
function waysIn(): Way[] {
	const ways: Way[] = [];
	const add = (
		name: string,
		search: string,
		go: (page: Page, load: Load) => boolean | Promise<boolean>,
		session: Record<string, string> = {}
	) => {
		let page: Page;
		ways.push({
			name,
			page: () => page,
			go(load) {
				page = openPage(search, session);
				return go(page, load);
			}
		});
	};
	const places = [
		...BIOMES.map((biome) => ({ name: `?biome=${biome}`, words: `biome=${biome}` })),
		...START_BIOMES.map(({ label, words }) => ({
			name: `Start in ${label}`,
			words: new URLSearchParams(words).toString()
		})),
		{ name: '?intro=0', words: 'intro=0' }
	];
	for (const { name, words } of places)
		for (const off of ['', 'biomecard=off']) {
			const search = `?${[words, off].filter(Boolean).join('&')}`;
			add(`${name} ${off}`.trim(), search, (page, load) => start(page, search, load, !off));
		}
	add('Reload to apply', '', (page, load) => start(page, '?intro=0', load, true), {
		[SKIP_INTRO_KEY]: '1'
	});
	add(
		'Continue to next level',
		'',
		(page, load) => {
			expect(consumeContinue(page.session), 'the mark').not.toBeNull();
			return start(page, continueSearch(''), load, true);
		},
		{ [CONTINUE_KEY]: '{"kills":1,"worth":1,"ms":1}' }
	);
	/** A page already flying in space. */
	const flying = (page: Page) => {
		clearLeftoverTitle(page.page as never);
		expect(page.frame({})).toBe(true);
	};
	for (const cardOn of [true, false])
		add(`space, through the doors${cardOn ? '' : ', no card'}`, '?intro=0', async (page, load) => {
			flying(page);
			const run = { arrives: true, doors: false, mission: { phase: 'ended', phaseMs: 5000 } };
			const flow = createArrivalFlow<string, string>({
				paintFrames: 2,
				load: async () => 'code',
				build: () => 'city',
				enter: (_, from) => ({ ...from, arrives: false }),
				leave: () => {},
				log: (message) => page.wrong.push(message)
			});
			let now = run as never;
			for (let f = 0; f < 20; f++) {
				const step = flow.frame(now, false);
				now = step.run as never;
				if (step.entered) {
					if (!cardOn) break;
					return rideCard(page, load, cardOnEntry(true, true, null, load.cut)!);
				}
				page.frame({ loading: loadingCovers(step.loading, null) }, { cardOn });
				await Promise.resolve();
			}
			return descend(page);
		});
	/** The arrival's own black, over a city already up. */
	const descend = (page: Page) => {
		let shows = false;
		for (let ms = 0; ms < 1500; ms += 50)
			shows = page.frame({ black: arrivalBlack(null, arrivalCover({ ms } as Arrival)) });
		return shows;
	};
	for (const cut of [false, true])
		add(`over a cutscene${cut ? ', reduced motion' : ''}`, '?intro=0', (page, load) => {
			page.paint();
			clearLeftoverTitle(page.page as never);
			return rideCard(page, load, startCard('start', cut, true));
		});
	add('back in after a loss', '?intro=0', (page) => {
		flying(page);
		return descend(page);
	});
	add('Restart pass, back on the deck', '?intro=0', (page) => {
		flying(page);
		return page.frame({ card: { ...startCard(), phase: 'open' } });
	});
	for (const how of ['joins', 'fails to load', 'loses the server'] as const)
		add(`a multiplayer world: ${how}`, '', async (page) => {
			page.paint();
			const overlay = createIntroOverlay(() => {});
			overlay.ready();
			page.frame({});
			page.joinCover.raise();
			page.frame({});
			overlay.dismiss();
			page.frame({});
			let close = () => {};
			let reloaded = false;
			const link = { open: true, onClose: (l: () => void) => void (close = l) };
			const wait = async () => {
				for (let f = 0; f < 5; f++) {
					page.frame({});
					await Promise.resolve();
				}
			};
			await enterBehind({ client: { keepAlive() {} }, link }, page.joinCover, {
				load: async () => {
					await wait();
					if (how === 'fails to load') throw new Error('404');
				},
				build: () => 'city',
				ready: async () => {
					await wait();
					if (how === 'loses the server') close();
				},
				enter: wait,
				drawn: wait,
				reload: () => (reloaded = true)
			}).catch(() => {
				overlay.restore('It could not load.');
				page.joinCover.lower();
			});
			const shows = page.frame({});
			// A failed join ends on the title, which offers the way in again; a lost one starts over.
			if (how === 'fails to load') return !shows && overlay !== null && page.titled;
			return how === 'loses the server' ? reloaded && !shows : shows;
		});
	return ways;
}

describe('every way into a world (#3304)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const ways = waysIn();
	it('has every biome and every Start in place', () => {
		for (const biome of BIOMES) expect(ways.some((w) => w.name === `?biome=${biome}`)).toBe(true);
		expect(ways.length).toBeGreaterThan(2 * (BIOMES.length + START_BIOMES.length));
	});
	for (const way of ways)
		it(`${way.name}: nothing seen, heard or pressed before the world, then all of it at once`, async () => {
			for (const load of LOADS) {
				expect(await way.go(load), `${load.name}: it never got there`).toBe(true);
				expect(way.page().wrong.slice(0, 3), load.name).toEqual([]);
			}
		});
});

describe('the one answer (#3304)', () => {
	it('names what covers the world', () => {
		expect(coveredBy(OPEN)).toBe(null);
		expect(coveredBy({ ...OPEN, title: true })).toBe('title');
		expect(coveredBy({ ...OPEN, joining: true })).toBe('joining');
		expect(coveredBy({ ...OPEN, loading: true })).toBe('loading');
		expect(coveredBy({ ...OPEN, card: startCard() })).toBe('card');
		expect(coveredBy({ ...OPEN, black: 1 })).toBe('black');
		expect(coveredBy({ ...OPEN, black: 0.9 })).toBe(null);
	});

	it('covers from before the first frame, and for good once the page is leaving', () => {
		const body = { dataset: {} as Record<string, string> };
		const said: boolean[] = [];
		const cover = createWorldCover(body, [{ cover: (on) => void said.push(on) }]);
		expect(cover.on).toBe(true);
		expect(said).toEqual([true]);
		cover.frame(OPEN);
		cover.frame(OPEN);
		expect(cover.on).toBe(false);
		expect(said, 'told only when it changes').toEqual([true, false]);
		cover.leave();
		expect(body.dataset['covered']).toBe('leaving');
		cover.frame(OPEN);
		expect(cover.on).toBe(true);
	});
});

describe('how long main.ts waits for the picture (#4500)', () => {
	const main = read('../main.ts');
	const wait = main.slice(main.indexOf('function awaitBiome('), main.indexOf('biomeIn = true;'));

	it('is for as long as anything is coming in, its sound with it', () => {
		expect(wait).toMatch(/progress: arrivals\.count/);
		expect(wait).toMatch(/loads: \[engineSound\.loaded\(\), openingSounds\]/);
		expect(main).toMatch(
			/allSettled\(\[regisVoice\.ready\(run\), engineSound\.loaded\(\)\]\)\.then\(openingHeard\)/
		);
	});
});

describe('what the page hides under a cover (#3304)', () => {
	const rule =
		/body\[data-covered\] main > :not\(([^)]*)\),\s*body\[data-covered\] > :not\(([^)]*)\)\s*\{\s*visibility: hidden !important;/.exec(
			css
		);
	const list = (names: string) =>
		names
			.split(',')
			.map((n) => n.trim())
			.sort();

	it('is everything but the covers, so a new button waits without being told', () => {
		expect(rule, 'the rule in ui/intro.css').not.toBeNull();
		expect(list(rule![1]!)).toEqual(
			['#biome-card', '#cut', '#door-flash', '#loading', '#scene', '#tip', 'dialog', 'h1'].sort()
		);
		expect(list(rule![2]!)).toEqual(
			['#boot-fail', '#cover-stuck', '#intro', 'dialog', 'main'].sort()
		);
	});

	it('holds from the first paint, before any script', () => {
		expect(html).toMatch(/<body data-intro="title" data-covered="boot">/);
	});
});
