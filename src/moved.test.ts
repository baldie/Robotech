import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BEHAVIOUR_KEY, CITY_BEHAVIOUR_KEY } from './core/ai/behaviourEdit';
import { MUTE_KEY } from './core/audio/mutePrefs';
import { DEV_KEY } from './core/devDevice';
import { EXPERIMENTS_KEY } from './core/experiments';
import { PREFS_KEY } from './core/input/prefs';
import { NAME_STORAGE_KEY } from './core/net/mp/worlds';
import { PERF_CAPTURE_KEY } from './core/perf';
import { LEGACY_START_CITY_KEY, START_BIOME_KEY } from './core/startBiome';
import { GRAPHICS_KEY } from './render/graphics';
import { CRASH_KEY } from './ui/crash/crashLog';

/**
 * The move to robocross.vercel.app (#2767): the script in index.html's <head>
 * that sends the old address to the new one and carries this device's saves
 * over in the link's `#` part. Run here against a fake page, one per address.
 */
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf-8');
/** Empty until the page has the script, so each case fails on what it expects. */
const code = /<script id="moved">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

const OLD = 'https://robotech.baldie.ai';
const NEW = 'https://robocross.vercel.app';

/** One valid value for every save that moves. */
const SAVES: Record<string, string> = {
	[PREFS_KEY]: '{"invertPitch":true,"invertWheel":false}',
	[GRAPHICS_KEY]: '["glints"]',
	[MUTE_KEY]: '{"music":true,"sound":false}',
	[NAME_STORAGE_KEY]: 'Zoë & Rick #1',
	'robotech.mp.name': 'Roy',
	'robotech.hiscore.name': 'ACE',
	'robotech.hiscore.mine': '["a1","b2"]',
	[DEV_KEY]: '1',
	[EXPERIMENTS_KEY]: '{"autopilot":"on"}',
	[START_BIOME_KEY]: 'city',
	[LEGACY_START_CITY_KEY]: '1',
	[PERF_CAPTURE_KEY]: '1',
	[BEHAVIOUR_KEY]: '{"rows":[]}',
	[CITY_BEHAVIOUR_KEY]: '{"rows":[1]}'
};

interface Visit {
	saves?: Record<string, string>;
	referrer?: string;
	/** Touching localStorage at all throws, as with storage blocked. */
	blocked?: boolean;
	/** Reading a key throws. */
	unreadable?: boolean;
}

/** Opens `address`; says where it went and what the page holds afterwards. */
function open(address: string, visit: Visit = {}) {
	const kept = new Map(Object.entries(visit.saves ?? {}));
	const at = new URL(address);
	const went: string[] = [];
	const bar = { url: address };
	const attrs = new Set<string>();
	const canonical = { href: `${NEW}/` };
	const store = {
		getItem(key: string) {
			if (visit.unreadable) throw new Error('SecurityError');
			return kept.get(key) ?? null;
		},
		setItem: (key: string, value: string) => void kept.set(key, value)
	};
	const window = {
		location: {
			protocol: at.protocol,
			host: at.host,
			hostname: at.hostname,
			pathname: at.pathname,
			search: at.search,
			hash: at.hash,
			replace: (url: string) => void went.push(url)
		},
		history: {
			state: null,
			replaceState: (_: unknown, __: string, url: string) =>
				void (bar.url = new URL(url, address).href)
		},
		document: {
			referrer: visit.referrer ?? '',
			documentElement: { setAttribute: (name: string) => void attrs.add(name) },
			querySelector: (selector: string) => (selector === 'link[rel="canonical"]' ? canonical : null)
		},
		get localStorage() {
			if (visit.blocked) throw new Error('SecurityError');
			return store;
		}
	};
	new Function('window', code)(window);
	return {
		went,
		bar: bar.url,
		saves: Object.fromEntries(kept),
		attrs,
		canonical: canonical.href
	};
}

/** What the new address is sent for `saves`, then opened with. */
function sent(saves: Record<string, string>, path = '/'): string {
	return open(`${OLD}${path}`, { saves }).went[0] ?? `${NEW}/#nothing-sent`;
}
const arrive = (link: string, visit: Visit = {}) => open(link, { referrer: `${OLD}/`, ...visit });
/** A link as the old address would write it, holding anything at all. */
const forged = (saves: unknown) =>
	`${NEW}/#robocross-saves=${encodeURIComponent(typeof saves === 'string' ? saves : JSON.stringify(saves))}`;

describe('the old address (#2767)', () => {
	it('sends the visitor to the same path and query on the new one', () => {
		expect(open(`${OLD}/`).went).toEqual([`${NEW}/`]);
		expect(open(`${OLD}/?world=abc%20d&intro=0`).went).toEqual([`${NEW}/?world=abc%20d&intro=0`]);
		expect(open(`${OLD}/some/path?x=1#part`).went).toEqual([`${NEW}/some/path?x=1#part`]);
	});

	it('cannot be steered to another host by an odd path', () => {
		const [to] = open(`${OLD}//evil.example/?a=@evil.example`).went;
		expect(to).toBeDefined();
		expect(new URL(to!).host).toBe('robocross.vercel.app');
	});

	it('marks the page as leaving, so boot.ts starts no game behind the redirect', () => {
		expect([...open(`${OLD}/?world=abc`).attrs]).toEqual(['data-moved']);
		expect([...open(`${NEW}/?world=abc`).attrs]).toEqual([]);
		const boot = readFileSync(new URL('./boot.ts', import.meta.url), 'utf-8');
		expect(boot).toContain("hasAttribute('data-moved')");
	});

	it('still redirects when the saves cannot be read', () => {
		for (const broken of [{ blocked: true }, { unreadable: true }])
			expect(open(`${OLD}/?world=abc`, broken).went).toEqual([`${NEW}/?world=abc`]);
	});

	it('still redirects when a save is too big for a link, and carries the rest', () => {
		const link = sent({ ...SAVES, [BEHAVIOUR_KEY]: JSON.stringify('x'.repeat(3_000_000)) });
		expect(link.length).toBeLessThan(500_000);
		const there = arrive(link).saves;
		expect(there[PREFS_KEY]).toBe(SAVES[PREFS_KEY]);
		expect(there[BEHAVIOUR_KEY]).toBeUndefined();
	});

	it('redirects no other address, and none twice', () => {
		for (const address of [
			`${NEW}/`,
			'http://localhost:5173/',
			'http://localhost:4173/?world=abc',
			'http://localhost:4180/',
			'https://robotech-git-main-baldie.vercel.app/',
			'https://robotech-abc123.vercel.app/',
			'https://robotech.baldie.ai.evil.example/',
			'https://www.robotech.baldie.ai/',
			'https://baldie.ai/'
		])
			expect(open(address, { saves: SAVES }).went, address).toEqual([]);
		// A move ends at the new address: opening what it sent goes nowhere.
		expect(sent(SAVES)).toMatch(/^https:\/\/robocross\.vercel\.app\/#robocross-saves=/);
		expect(arrive(sent(SAVES)).went).toEqual([]);
	});
});

describe('the saves carried over (#2767)', () => {
	it('every setting, name and record arrives as it was', () => {
		expect(arrive(sent(SAVES)).saves).toMatchObject(SAVES);
	});

	it('leaves the stored errors and unknown keys behind', () => {
		const link = sent({ [CRASH_KEY]: '[]', other: 'x', [NAME_STORAGE_KEY]: 'Rick' });
		const there = arrive(link).saves;
		expect(there[NAME_STORAGE_KEY]).toBe('Rick');
		expect(there).not.toHaveProperty([CRASH_KEY]);
		expect(there).not.toHaveProperty('other');
	});

	it('leaves a gravity slider value behind: it is 2.0x for everybody now (#3022)', () => {
		const saves = { 'robotech.gravity': '3', [NAME_STORAGE_KEY]: 'Rick' };
		for (const link of [sent(saves), forged(saves)])
			expect(arrive(link).saves).not.toHaveProperty(['robotech.gravity']);
		expect(arrive(forged(saves)).saves[NAME_STORAGE_KEY]).toBe('Rick');
	});

	it('never overwrites a save the new address has', () => {
		const mine = { [NAME_STORAGE_KEY]: 'Lisa', [DEV_KEY]: '' };
		const there = arrive(sent(SAVES), { saves: mine }).saves;
		expect(there[NAME_STORAGE_KEY]).toBe('Lisa');
		expect(there[DEV_KEY]).toBe('');
		expect(there[MUTE_KEY]).toBe(SAVES[MUTE_KEY]);
	});

	it('moves in once: a later old link does not bring back what was since cleared', () => {
		const first = arrive(sent(SAVES)).saves;
		expect(first[DEV_KEY]).toBe('1');
		// "Lock this device" clears the flag; then an old invite is opened again.
		const locked = { ...first };
		delete locked[DEV_KEY];
		const again = arrive(sent(SAVES), { saves: locked });
		expect(again.saves).toEqual(locked);
		expect(again.bar).toBe(`${NEW}/`);
	});

	it('takes the saves out of the address bar and keeps the rest of the link', () => {
		const link = sent(SAVES, '/?world=abc&intro=0#part');
		expect(link).toContain('robocross-saves=');
		expect(arrive(link).bar).toBe(`${NEW}/?world=abc&intro=0#part`);
		expect(arrive(sent(SAVES, '/?world=abc')).bar).toBe(`${NEW}/?world=abc`);
		// Cleared even when they are refused, or cannot be stored.
		expect(arrive(forged('{nope')).bar).toBe(`${NEW}/`);
		expect(arrive(forged(SAVES), { referrer: 'https://evil.example/' }).bar).toBe(`${NEW}/`);
		expect(arrive(forged(SAVES), { blocked: true }).bar).toBe(`${NEW}/`);
	});

	it('takes saves only from the old address, and only at the new one', () => {
		expect(arrive(forged(SAVES)).saves).toMatchObject(SAVES);
		for (const referrer of ['', 'https://evil.example/', `${OLD}.evil.example/`, `${NEW}/`])
			expect(arrive(forged(SAVES), { referrer }).saves, referrer).toEqual({});
		const preview = forged(SAVES).replace(NEW, 'https://robotech-abc123.vercel.app');
		expect(arrive(preview).saves).toEqual({});
	});

	it('refuses each value that is not what its key holds, and keeps the good ones', () => {
		const good = { [NAME_STORAGE_KEY]: 'Rick' };
		const bad: [string, unknown][] = [
			['other', 'x'],
			['__proto__', 'x'],
			['constructor', 'x'],
			[CRASH_KEY, '[]'],
			[PREFS_KEY, '{nope'],
			[PREFS_KEY, 'null'],
			[PREFS_KEY, '7'],
			[PREFS_KEY, { invertPitch: true }],
			[DEV_KEY, 'yes'],
			[START_BIOME_KEY, '<b>'],
			['robotech.mp.name', 'x'.repeat(65)],
			['robotech.mp.name', 'a\nb'],
			['robotech.mp.name', null]
		];
		for (const [key, value] of bad) {
			const there = arrive(
				forged(`{${JSON.stringify(key)}:${JSON.stringify(value)},"robotech.name":"Rick"}`)
			).saves;
			const label = `${key}: ${JSON.stringify(value)}`;
			expect(there, label).toMatchObject(good);
			expect(Object.hasOwn(there, key), label).toBe(false);
		}
	});

	it('survives a payload that is not saves at all', () => {
		for (const junk of ['', '{nope', 'null', '7', '[]', '"x"'])
			expect(arrive(forged(junk)).bar, junk).toBe(`${NEW}/`);
		expect(arrive(`${NEW}/#robocross-saves=%E0%A4%A`).bar).toBe(`${NEW}/`);
	});

	it('leaves an ordinary visit alone', () => {
		const visit = open(`${NEW}/?world=abc#part`, { saves: { [NAME_STORAGE_KEY]: 'Rick' } });
		expect(visit.bar).toBe(`${NEW}/?world=abc#part`);
		expect(visit.saves).toEqual({ [NAME_STORAGE_KEY]: 'Rick' });
		expect(code).not.toBe('');
	});
});

describe('the canonical link (#2767)', () => {
	it('names the new address, before the script that reads it', () => {
		const link = `<link rel="canonical" href="${NEW}/" />`;
		expect(html).toContain(link);
		expect(html.indexOf(link)).toBeLessThan(html.indexOf('<script id="moved">'));
	});

	it('keeps an invite, so sharing the page from a browser menu shares the world', () => {
		expect(open(`${NEW}/?intro=0&world=a%26b`).canonical).toBe(`${NEW}/?world=a%26b`);
		expect(open(`${NEW}/?intro=0`).canonical).toBe(`${NEW}/`);
	});

	it('the script runs before the stylesheet, the title script and the game', () => {
		const at = html.indexOf('<script id="moved">');
		expect(at).toBeGreaterThan(0);
		for (const later of ['<link rel="stylesheet"', '<script>', '<script type="module"'])
			expect(at, later).toBeLessThan(html.indexOf(later));
	});
});
