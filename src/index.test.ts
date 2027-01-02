import { LOADING_LINE_EARTH, LOADING_LINE_SHIP, loadingLine } from './core/biomeCard/card';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { biomeName } from './core/biomeCard/card';
import { BIOMES } from './core/city/pick';
import { CONTINUE_KEY } from './core/continue/continue';
import { DEV_KEY, isUnlocked } from './core/devDevice';
import { EXPERIMENTS_KEY, deviceExperiments, experimentSearch } from './core/experiments';
import { SKIP_INTRO_KEY, introEnabled } from './core/intro/launch';
import {
	LEGACY_START_CITY_KEY,
	loadStartBiome,
	START_BIOME_KEY,
	START_BIOMES,
	startBiomeSearch
} from './core/startBiome';
import { LOAD_FAILED, LOADING_PROMPT, NO_SCRIPT } from './ui/intro';

/**
 * `index.html` is the first paint: what a friend sees before ~330 KB of bundle
 * has run (#104). Asserted on its text, since the tests have no DOM.
 */
const bytes = readFileSync(new URL('../index.html', import.meta.url));
const html = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

describe('index.html text', () => {
	it('is valid UTF-8 with no replacement characters (#104: "SDF-1�")', () => {
		expect(html).not.toContain('�');
		expect(html).toContain('Loading jet fighter and Star Defense Fortress 1 (SDF-1)…');
	});

	it('says Earth, not the Veritech or SDF-1, on an Earth first paint (#3645)', () => {
		expect(html.split(LOADING_LINE_EARTH).length - 1).toBe(2);
		expect(loadingLine('earth')).toBe('Loading Earth…');
		expect(loadingLine('city')).toBe('Loading jet fighter and Star Defense Fortress 1 (SDF-1)…');
		expect(loadingLine('space')).toBe('Loading jet fighter and Star Defense Fortress 1 (SDF-1)…');
		expect(html).toContain(LOADING_LINE_SHIP);
	});

	it('says Earth on first paint for a link or a stored Start in pick (#3645)', () => {
		const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
			.map((m) => m[1]!)
			.find((c) => c.includes('robotech.startbiome') && c.includes(LOADING_LINE_EARTH))!;
		const paint = (search: string, store: Record<string, string> = {}) => {
			const line = { textContent: LOADING_LINE_SHIP };
			new Function('location', 'document', 'localStorage', code)(
				{ search },
				{ getElementById: () => line },
				{ getItem: (key: string) => store[key] ?? null }
			);
			return line.textContent;
		};
		const unlocked = { 'robotech.dev': '1' };
		expect(paint('?biome=earth')).toBe(LOADING_LINE_EARTH);
		for (const start of ['earth', 'yard', 'opening'])
			expect(paint('', { ...unlocked, 'robotech.startbiome': start })).toBe(LOADING_LINE_EARTH);
		// Not Earth: no pick, a locked device, the city pick, or a link word that wins.
		expect(paint('')).toBe(LOADING_LINE_SHIP);
		expect(paint('', { 'robotech.startbiome': 'earth' })).toBe(LOADING_LINE_SHIP);
		expect(paint('', { ...unlocked, 'robotech.startbiome': 'city' })).toBe(LOADING_LINE_SHIP);
		expect(paint('?biome=city', { ...unlocked, 'robotech.startbiome': 'earth' })).toBe(
			LOADING_LINE_SHIP
		);
	});

	it('declares its charset first thing in <head>', () => {
		const head = html.slice(html.indexOf('<head>'));
		expect(head).toMatch(/^<head>\s*<meta charset="utf-8" \/>/);
	});
});

describe('the first paint', () => {
	it('hides Restart pass until the bundle says this device may show it (#1597)', () => {
		// A locked device never flashes it while loading: main.ts unhides it on an unlocked one.
		expect(html).toMatch(/<button id="reset" type="button" hidden>/);
	});

	it('opens on the title, so the HUD is hidden before any script runs', () => {
		expect(html).toMatch(/<body data-intro="title" data-covered="boot">/);
	});

	it('clears the title for ?intro=0 before the HUD is parsed', () => {
		const end = html.indexOf('</section>');
		const script = html.indexOf('<script>', end);
		expect(script).toBeGreaterThan(end);
		expect(html.slice(end, script).trim()).toBe('</section>');
		for (const hud of ['id="loading"', 'id="sight"', 'id="instruments"', 'id="fps"', '<nav'])
			expect(html.indexOf(hud)).toBeGreaterThan(script);
	});

	it('hides the FPS readout through the title, the deck and the launch (#167)', () => {
		const css = readFileSync(new URL('./ui/intro.css', import.meta.url), 'utf-8');
		for (const phase of ['title', 'deck', 'launch']) {
			const rule = new RegExp(String.raw`body\[data-intro='${phase}'\] :is\(([^)]*)\)`).exec(
				css
			)![1]!;
			expect(rule, phase).toContain('#fps');
			expect(rule, phase).toContain('#sight');
		}
	});

	it('hides the FPS readout while loading or stopped on a failure (#167 review)', () => {
		// main.ts removes #loading once the game runs; until then it holds the
		// loading line or the failure (no WebGL, a load error).
		const css = readFileSync(new URL('./ui/intro.css', import.meta.url), 'utf-8');
		expect(css).toMatch(/#loading ~ #fps\s*\{\s*visibility: hidden;/);
		expect(html.indexOf('id="loading"')).toBeLessThan(html.indexOf('id="fps"'));
	});

	it('skips exactly when introEnabled() says to, with the stored experiments and Start in biome only when unlocked (#255, #1597, #2024, #2160, #3302)', () => {
		const code = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
		const searches = [
			'',
			'?intro=1',
			'?touch=tilt',
			'?intro=0',
			'?stars=dense&intro=0',
			'?intro=off',
			'?intro=%20FALSE%20',
			'?intro=no',
			// Every biome there is, and every row of Start in as a link: a new one joins by itself (#3302).
			...BIOMES.map((biome) => `?biome=${biome}`),
			...START_BIOMES.map(({ words }) => `?${new URLSearchParams(words).toString()}`),
			'?biome=%20CITY',
			'?biome=%20EARTH',
			'?biome=',
			'?at=inside',
			'?at=%20INSIDE',
			'?at=bunkerstair',
			'?at=%20BunkerStair',
			'?at=chase',
			'?at=breach',
			'?at=yard',
			'?interior=3',
			'?interior=%20',
			'?kit=sd_macross',
			'?kit=%20',
			'?biome=space&kit=sd_macross'
		];
		const stores: (string | null | 'throws')[] = [
			null,
			'{"biome":"city"}',
			'{"biome":"space"}',
			'{"autopilot":"on"}',
			'{"biome":7}',
			'{"at":"inside"}',
			'{"at":" INSIDE "}',
			'{"at":"chase"}',
			'{"at":"breach"}',
			'{"at":7}',
			'{nope',
			'null',
			'throws'
		];
		for (const search of [...searches, '?at=arrival', '?biome=city&at=arrival']) {
			for (const raw of stores) {
				for (const unlocked of [true, false]) {
					for (const startPick of [
						{ label: 'default', biome: null, legacy: null },
						...START_BIOMES.map(({ id }) => ({ label: id, biome: id, legacy: null })),
						{ label: 'unknown', biome: 'moon', legacy: null },
						{ label: 'legacy city', biome: null, legacy: '1' },
						{ label: 'unknown+legacy', biome: 'moon', legacy: '1' }
					]) {
						const store = {
							getItem: (key: string) => {
								if (raw === 'throws') throw new Error('SecurityError');
								if (key === DEV_KEY) return unlocked ? '1' : null;
								if (key === START_BIOME_KEY) return startPick.biome;
								if (key === LEGACY_START_CITY_KEY) return startPick.legacy;
								return key === EXPERIMENTS_KEY ? raw : null;
							},
							setItem: () => {}
						};
						const attrs = new Set(['data-intro']);
						let removed = false;
						const document = {
							body: { removeAttribute: (name: string) => attrs.delete(name) },
							getElementById: (id: string) =>
								id === 'intro' ? { remove: () => (removed = true) } : null
						};
						new Function('location', 'document', 'localStorage', 'sessionStorage', code)(
							{ search },
							document,
							store,
							null
						);
						// A locked device ignores stored picks (#1597): the title skips by the link alone.
						// As main.ts boots: the experiments, then Start in (#2160).
						const skipped = !introEnabled(
							startBiomeSearch(
								experimentSearch(search, deviceExperiments(store, isUnlocked(store))),
								loadStartBiome(store, isUnlocked(store))
							)
						);
						const label = `${search} with ${String(raw)}, ${unlocked ? 'unlocked' : 'locked'}, start in ${startPick.label}`;
						expect(attrs.has('data-intro'), label).toBe(!skipped);
						expect(removed, label).toBe(skipped);
					}
				}
			}
		}
	});

	it('skips the title once when the reload flag is set, and not when storage throws (#290)', () => {
		const code = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
		const run = (session: unknown) => {
			const attrs = new Set(['data-intro']);
			const document = {
				body: { removeAttribute: (name: string) => attrs.delete(name) },
				getElementById: () => ({ remove: () => {} })
			};
			const local = { getItem: () => null };
			new Function('location', 'document', 'localStorage', 'sessionStorage', code)(
				{ search: '' },
				document,
				local,
				session
			);
			return !attrs.has('data-intro');
		};
		const set = { getItem: (k: string) => (k === SKIP_INTRO_KEY ? '1' : null) };
		const unset = { getItem: () => null };
		const throws = {
			getItem: () => {
				throw new Error('SecurityError');
			}
		};
		expect(run(set)).toBe(true);
		expect(run(unset)).toBe(false);
		expect(run(throws)).toBe(false);
		expect(run(null)).toBe(false);
	});

	it('goes straight to the next level’s card, never the title, when one was continued to (#2907)', () => {
		const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
		const paint = (search: string, session: unknown) => {
			const attrs = new Set(['data-intro']);
			const name = { textContent: '' };
			const slow = { hidden: true };
			const card = {
				hidden: true,
				querySelector: (sel: string) => (sel === '.biome-card-name' ? name : slow)
			};
			const document = {
				body: { removeAttribute: (a: string) => attrs.delete(a) },
				getElementById: (id: string) => (id === 'biome-card' ? card : { remove: () => {} })
			};
			for (const code of scripts.filter((s) => s.includes('sessionStorage')))
				new Function('location', 'document', 'localStorage', 'sessionStorage', code)(
					{ search },
					document,
					{ getItem: () => null },
					session
				);
			return { title: attrs.has('data-intro'), card: !card.hidden, name: name.textContent, slow };
		};
		// Any mark counts, a damaged one too, as `consumeContinue` has it; whatever the link says.
		for (const mark of ['{"kills":1,"worth":2,"ms":3}', ''])
			for (const search of ['', '?intro=1', '?biome=city&at=chase&wave=won'])
				expect(
					paint(search, { getItem: (k: string) => (k === CONTINUE_KEY ? mark : null) })
				).toEqual({
					title: false,
					card: true,
					name: biomeName('earth').name,
					slow: { hidden: false }
				});
		const throws = {
			getItem: () => {
				throw new Error('SecurityError');
			}
		};
		for (const session of [{ getItem: () => null }, throws, null])
			expect(paint('', session)).toMatchObject({ title: true, card: false });
	});
});

/** The inline script that catches a load that dies before main.ts can say so (#115). */
function fallbackScript(): string {
	const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
	const code = scripts.find((s) => s.includes('could not load'));
	expect(code, 'the load-failure script').toBeDefined();
	return code!;
}

const ORIGIN = 'https://robotech.example';
interface FakeError {
	target: unknown;
	filename?: string;
	message?: string;
}
/** An uncaught error from our own bundle. */
const OWN_THROW = { filename: `${ORIGIN}/assets/index-abc.js`, message: 'Uncaught Error: boom' };
const OWN_SCRIPT = { tagName: 'SCRIPT', src: `${ORIGIN}/assets/index-abc.js` };
interface Line {
	textContent: string;
	hidden?: boolean;
}
/** Runs the fallback against a fake page and returns its error listener. */
function armFallback(nodes: {
	prompt?: Line;
	bar?: Line;
	loading?: Line;
	card?: Line;
	titleTip?: Line;
}) {
	let listener: ((event: FakeError) => void) | null = null;
	let capture = false;
	const window = {
		location: { origin: ORIGIN },
		addEventListener(type: string, fn: typeof listener, useCapture: boolean) {
			if (type === 'error') [listener, capture] = [fn, useCapture];
		}
	};
	const document = {
		querySelector: (sel: string) =>
			(sel === '#intro .intro-prompt'
				? nodes.prompt
				: sel === '#intro .intro-progress'
					? nodes.bar
					: sel === '#intro .intro-tip'
						? nodes.titleTip
						: null) ?? null,
		getElementById: (id: string) =>
			(id === 'loading' ? nodes.loading : id === 'biome-card' ? nodes.card : null) ?? null
	};
	new Function('window', 'document', fallbackScript())(window, document);
	expect(listener).not.toBeNull();
	// Capture, or a <script> 404 (which does not bubble) never reaches window.
	expect(capture).toBe(true);
	return (target: unknown, extra: Omit<FakeError, 'target'> = OWN_THROW) =>
		listener!({ target, ...extra });
}

describe('the title’s first paint offers both ways to play and Top scores (#4495, #4496)', () => {
	const section = /<section id="intro"[\s\S]*?\n\t\t<\/section>/.exec(html)![0];

	it('has the campaign button, Multiplayer and its spinner, and Top scores in the page itself, no script run', () => {
		expect(section).toMatch(
			/<button[^>]*id="campaign"[^>]*>\s*Single player campaign\s*<\/button>/
		);
		expect(section).toMatch(/class="mp-row-label"[^>]*>Multiplayer</);
		// Turning from the start: nothing has to come in for it to show.
		expect(section).toMatch(/<span class="mp-spinner"(?![^>]*hidden)/);
		expect(section).toMatch(/<button[^>]*id="mp-new"[^>]*\sdisabled[\s\S]*?Start a new server/);
		expect(section).toMatch(/<button[^>]*id="title-scores-btn"[^>]*>\s*Top scores\s*<\/button>/);
		expect(section).not.toContain('<script');
		expect(section.indexOf('id="campaign"')).toBeLessThan(section.indexOf('mp-row-label'));
		expect(section.indexOf('id="mp-new"')).toBeLessThan(section.indexOf('id="title-scores-btn"'));
	});

	it('styles them in the stylesheet the first paint waits for', () => {
		const css = readFileSync(new URL('./ui/intro.css', import.meta.url), 'utf-8');
		for (const rule of [
			'#campaign',
			'.mp-spinner',
			'.mp-row',
			'.mp-world-btn',
			'#title-scores-btn'
		])
			expect(css, rule).toMatch(new RegExp(`^${rule.replace(/[.#]/, '\\$&')}[ ,{]`, 'm'));
		expect(readFileSync(new URL('./style.css', import.meta.url), 'utf-8')).toContain(
			"@import './ui/intro.css'"
		);
		expect(css).toMatch(/\.mp-spinner[^}]*animation: [^;]*infinite/);
		// A failed load stops it: nothing is being looked for.
		expect(css).toMatch(/:has\(\.intro-progress\[hidden\]\) \.mp-spinner/);
	});

	it('with JavaScript off it offers none of them', () => {
		const head = html.slice(0, html.indexOf('</head>'));
		const off = /<noscript>\s*<style>([\s\S]*?)<\/style>/.exec(head)![1];
		expect(off).toContain('#intro > #campaign');
		expect(off).toContain('#intro > .mp-row');
		expect(off).toContain('#intro > #title-scores-btn');
	});
});

describe('a load that fails before the game can say so (#115)', () => {
	it('the prompt says it is loading before any script runs', () => {
		expect(html).toContain(
			`<p class="intro-prompt" role="status" aria-live="polite">${LOADING_PROMPT}</p>`
		);
	});

	it('tells a friend with JavaScript off what to do', () => {
		const section = /<section id="intro"[\s\S]*?<\/section>/.exec(html)![0];
		expect(section).toContain(`<noscript><p class="intro-prompt">${NO_SCRIPT}</p></noscript>`);
		// ...and hides the "Loading…" that would never move.
		const head = html.slice(0, html.indexOf('</head>'));
		expect(head).toMatch(
			/<noscript>\s*<style>[^<]*#intro > \.intro-prompt[^<]*<\/style>\s*<\/noscript>/
		);
	});

	it('runs before the bundle, so it sees the bundle fail', () => {
		const at = html.indexOf(fallbackScript());
		expect(at).toBeGreaterThan(0);
		expect(at).toBeLessThan(html.indexOf('<script type="module"'));
	});

	it('says the game could not load when the bundle 404s or throws', () => {
		for (const target of [OWN_SCRIPT, {}]) {
			const prompt = { textContent: LOADING_PROMPT };
			const bar = { textContent: '', hidden: false };
			const titleTip = { textContent: 'A tip.', hidden: false };
			armFallback({ prompt, bar, titleTip })(target);
			expect(prompt.textContent).toBe(LOAD_FAILED);
			expect(bar.hidden).toBe(true);
			// Nor is a tip left over the reason why (#4202).
			expect(titleTip.hidden).toBe(true);
		}
	});

	it('takes the next level’s card off what it says (#2907)', () => {
		const loading = { textContent: 'Loading jet fighter and Star Defense Fortress 1 (SDF-1)…' };
		const card = { textContent: '', hidden: false };
		armFallback({ loading, card })(OWN_SCRIPT);
		expect(loading.textContent).toBe(LOAD_FAILED);
		expect(card.hidden).toBe(true);
	});

	it('leaves a message main.ts already wrote, and a ready prompt, alone', () => {
		for (const said of ['This browser cannot draw 3D', 'Click or press Space to launch']) {
			const prompt = { textContent: said };
			armFallback({ prompt, bar: { textContent: '' } })({});
			expect(prompt.textContent).toBe(said);
		}
	});

	it('ignores a broken image or stylesheet', () => {
		const prompt = { textContent: LOADING_PROMPT };
		armFallback({ prompt })({ tagName: 'IMG' });
		expect(prompt.textContent).toBe(LOADING_PROMPT);
	});

	it('uses the loading line when ?intro=0 removed the title', () => {
		const loading = { textContent: 'Loading jet fighter and Star Defense Fortress 1 (SDF-1)…' };
		armFallback({ loading })(OWN_SCRIPT);
		expect(loading.textContent).toBe(LOAD_FAILED);
	});

	it("ignores errors that are not the game's: extensions, third-party scripts, ResizeObserver (#119 review)", () => {
		const cases: [unknown, Omit<FakeError, 'target'>][] = [
			// A page-injecting extension throws in the main world.
			[{}, { filename: 'chrome-extension://abc/inject.js', message: 'Uncaught TypeError: x' }],
			// A blocked third-party <script> (e.g. the Vercel preview toolbar).
			[{ tagName: 'SCRIPT', src: 'https://vercel.live/_next-live/feedback/feedback.js' }, {}],
			// The benign loop notice, which carries no filename at all.
			[
				{},
				{ filename: '', message: 'ResizeObserver loop completed with undelivered notifications.' }
			]
		];
		for (const [target, extra] of cases) {
			const prompt = { textContent: LOADING_PROMPT };
			const bar = { textContent: '', hidden: false };
			armFallback({ prompt, bar })(target, extra);
			expect(prompt.textContent).toBe(LOADING_PROMPT);
			expect(bar.hidden).toBe(false);
		}
	});
});
