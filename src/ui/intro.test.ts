import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIntro, defaultIntroTuning, stepIntro } from '../core/intro/launch';
import { introEnabled } from '../core/intro/launch';
import { clearLeftoverTitle, createIntroOverlay, launchPrompt, titleSearch } from './intro';

describe('launchPrompt', () => {
	it('tells a mouse player they can click or press Space', () => {
		expect(launchPrompt('mouse')).toBe('Click or press Space to launch');
	});
	it('tells a pad player to press A', () => {
		expect(launchPrompt('gamepad')).toBe('Press A to launch');
	});
	it('tells a touch player how to launch and steer in one short line (#76)', () => {
		expect(launchPrompt('touch')).toBe('Tap to launch · drag to steer');
		expect(launchPrompt('touch', 'tilt')).toBe('Tap to launch · tilt to steer');
		for (const scheme of ['drag', 'tilt'] as const)
			expect(launchPrompt('touch', scheme).length).toBeLessThanOrEqual(32);
	});
});

type Listener = (event: unknown) => void;

function stubIntroDom() {
	const clicks = new Set<Listener>();
	const keys = new Set<Listener>();
	/** As the browser does: a listener goes when its signal aborts. */
	const listen =
		(into: Set<Listener>) => (_type: string, l: Listener, o?: { signal?: AbortSignal }) => {
			into.add(l);
			o?.signal?.addEventListener('abort', () => into.delete(l));
		};
	const classes = new Set<string>();
	const attrs = new Map<string, string>();
	const fill = { style: { transform: '' } };
	const bar = { hidden: false, firstElementChild: fill, setAttribute: vi.fn() };
	const prompt = { textContent: '' };
	const root = {
		classList: {
			add: (c: string) => classes.add(c),
			toggle: (c: string, on?: boolean) => (on ? classes.add(c) : classes.delete(c)),
			contains: (c: string) => classes.has(c)
		},
		toggleAttribute: (name: string, on?: boolean) =>
			on ? attrs.set(name, '') : attrs.delete(name),
		setAttribute: (name: string, val: string) => attrs.set(name, val),
		addEventListener: listen(clicks),
		querySelector: (sel: string) => (sel === '.intro-progress' ? bar : prompt)
	};
	const body = { dataset: {} as Record<string, string> };
	const page = { dialogOpen: false };
	vi.stubGlobal('document', {
		body,
		querySelector: (sel: string) => {
			if (sel === 'dialog[open]') return page.dialogOpen ? {} : null;
			return sel === '#intro' ? root : null;
		}
	});
	vi.stubGlobal('window', { addEventListener: listen(keys) });
	return {
		classes,
		attrs,
		body,
		page,
		prompt,
		click: () => clicks.forEach((l) => l({ target: null })),
		space: () =>
			keys.forEach((l) => l({ code: 'Space', repeat: false, target: null, preventDefault() {} }))
	};
}

describe('a title the page left up on a run that has none (#3302)', () => {
	/** index.html as it is when its first-paint script did not clear the title. */
	function leftover() {
		const attrs = new Set(['data-intro']);
		let title: { remove: () => void } | null = { remove: () => (title = null) };
		const page = {
			body: { removeAttribute: (name: string) => attrs.delete(name) },
			querySelector: (sel: string) => (sel === '#intro' ? title : null)
		} as unknown as Document;
		return { page, attrs, up: () => title !== null };
	}

	it('takes the title away, and the phase that hides the HUD with it', () => {
		const { page, attrs, up } = leftover();
		clearLeftoverTitle(page);
		expect(up()).toBe(false);
		expect(attrs.has('data-intro')).toBe(false);
	});

	it('does nothing where the page had cleared it already', () => {
		const { page, up } = leftover();
		clearLeftoverTitle(page);
		expect(() => clearLeftoverTitle(page)).not.toThrow();
		expect(up()).toBe(false);
	});
});

describe('IntroOverlay launch and dismiss (#2213)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('launch() consumes a single-player press and calls onLaunch', () => {
		stubIntroDom();
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		overlay.launch();
		expect(onLaunch).toHaveBeenCalledTimes(1);
		expect(overlay.consume()).toBe(true);
		expect(overlay.consume()).toBe(false);
	});

	it('dismiss() keeps #intro hidden when update("title") runs on subsequent frames', () => {
		const { classes, body } = stubIntroDom();
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		overlay.dismiss();
		expect(onLaunch).not.toHaveBeenCalled();
		expect(classes.has('gone')).toBe(true);
		expect(body.dataset['intro']).toBe('flight');

		// Next frame before async city load finishes still reports phase 'title'.
		overlay.update('title', 'mouse');
		expect(classes.has('gone')).toBe(true);
		expect(body.dataset['intro']).toBe('flight');
	});
});

describe('a title that says why the last join came to nothing (#3344)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('keeps the line over the launch prompt, and launches as ever', () => {
		const { prompt, click } = stubIntroDom();
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		overlay.say('Away.');
		expect(prompt.textContent).toBe(`Away.\n${launchPrompt('mouse')}`);
		overlay.update('title', 'gamepad');
		expect(prompt.textContent).toBe(`Away.\n${launchPrompt('gamepad')}`);
		click();
		expect(onLaunch).toHaveBeenCalledTimes(1);
	});
});

describe('a joined city that could not load gives the title back (#2512)', () => {
	afterEach(() => vi.unstubAllGlobals());
	const FAILED = 'The city could not load.';
	const pad = (down: boolean) =>
		[{ buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down && i === 0 })) }] as never;

	/** Ready, a world joined (the title dismissed), then its city's code did not come. */
	function stranded() {
		const dom = stubIntroDom();
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		overlay.dismiss();
		overlay.update('title', 'mouse');
		overlay.restore(FAILED);
		const phaseAfterStep = () =>
			stepIntro(
				createIntro('title', defaultIntroTuning),
				1000 / 60,
				overlay.consume(),
				defaultIntroTuning,
				1
			).phase;
		return { ...dom, overlay, onLaunch, phaseAfterStep };
	}

	it.each(['click', 'space', 'pad'] as const)('a %s launches again, once', (press) => {
		const s = stranded();
		if (press === 'pad') {
			s.overlay.pollPads(pad(false));
			s.overlay.pollPads(pad(true));
		} else s[press]();
		expect(s.phaseAfterStep()).toBe('deck');
		s.click();
		s.space();
		expect(s.onLaunch).toHaveBeenCalledTimes(1);
	});

	it('shows the title and says why, whatever device is in use', () => {
		const s = stranded();
		expect(s.classes.has('gone')).toBe(false);
		expect(s.attrs.has('inert')).toBe(false);
		expect(s.attrs.get('aria-hidden')).toBe('false');
		expect(s.body.dataset['intro']).toBe('title');
		expect(s.prompt.textContent).toBe(`${FAILED}\n${launchPrompt('mouse')}`);
		s.overlay.update('title', 'gamepad');
		expect(s.prompt.textContent).toBe(`${FAILED}\n${launchPrompt('gamepad')}`);
	});

	it('a button held since before the failure is not a launch', () => {
		const s = stranded();
		s.overlay.dismiss();
		s.overlay.pollPads(pad(true));
		s.overlay.restore(FAILED);
		s.overlay.pollPads(pad(true));
		expect(s.phaseAfterStep()).toBe('title');
	});

	it('joining again after a failure hides the title again', () => {
		const s = stranded();
		s.overlay.dismiss();
		s.overlay.update('title', 'mouse');
		expect(s.classes.has('gone')).toBe(true);
		s.click();
		expect(s.onLaunch).not.toHaveBeenCalled();
	});
});

describe('a gamepad behind an open dialog (#2509)', () => {
	afterEach(() => vi.unstubAllGlobals());

	const pad = (...down: number[]) =>
		({ buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })) }) as never;

	function readyOverlay() {
		const { page } = stubIntroDom();
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		return { page, onLaunch, overlay };
	}

	it.each([
		['A', 0],
		['Start', 9]
	])('%s does not launch while the join window is open', (_name, button) => {
		const { page, onLaunch, overlay } = readyOverlay();
		page.dialogOpen = true;
		overlay.pollPads([pad(button)]);
		expect(onLaunch).not.toHaveBeenCalled();
		expect(overlay.consume()).toBe(false);
	});

	it('a button held as the window closes is not a fresh press; the next one launches', () => {
		const { page, onLaunch, overlay } = readyOverlay();
		page.dialogOpen = true;
		overlay.pollPads([pad(0)]);
		page.dialogOpen = false;
		overlay.pollPads([pad(0)]);
		expect(onLaunch).not.toHaveBeenCalled();
		overlay.pollPads([pad()]);
		overlay.pollPads([pad(0)]);
		expect(onLaunch).toHaveBeenCalledTimes(1);
		expect(overlay.consume()).toBe(true);
	});
});

describe('a run that would open on a title the page has put away (#3304)', () => {
	const page = (title: unknown) => ({ querySelector: () => title }) as never;
	it('starts with none, rather than wait on it for good', () => {
		for (const search of ['', '?intro=1', '?stars=dense'])
			expect(introEnabled(titleSearch(search, page(null))), search).toBe(false);
	});
	it('leaves every other start as it was', () => {
		for (const search of ['', '?intro=1', '?touch=tilt'])
			expect(titleSearch(search, page({}))).toBe(search);
		for (const search of ['?biome=city', '?intro=0'])
			expect(titleSearch(search, page(null))).toBe(search);
	});
});
