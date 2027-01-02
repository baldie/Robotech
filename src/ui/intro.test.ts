import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIntro, defaultIntroTuning, stepIntro } from '../core/intro/launch';
import { introEnabled } from '../core/intro/launch';
import { clearLeftoverTitle, createIntroOverlay, flyHint, titleSearch } from './intro';
import { FakeDoc, fakePad, firstPaint, key, type PadButton } from './mp/fakePage.checks';

describe('flyHint (#4495)', () => {
	it('tells a touch player how to steer, in a word or three (#76), and nobody else anything', () => {
		expect(flyHint('touch')).toBe('Drag to steer');
		expect(flyHint('touch', 'tilt')).toBe('Tilt to steer');
		expect([flyHint('mouse'), flyHint('gamepad')]).toEqual(['', '']);
	});
});

/** The page's own title, and the ways to press its campaign button. */
function stubIntroDom() {
	const doc = new FakeDoc();
	const root = firstPaint(doc);
	const campaign = root.querySelector('#campaign');
	vi.stubGlobal('document', doc);
	vi.stubGlobal('window', { addEventListener() {} });
	return {
		doc,
		root,
		gone: () => root.classList.contains('gone'),
		prompt: root.querySelector('.intro-prompt')!,
		click: () => campaign?.click(),
		space: () => key(doc, ' ', 'Space')
	};
}
/** A pad, and what it holds given to the overlay. */
function pads(overlay: { pollPads(pads: readonly (Gamepad | null)[]): void }) {
	const pad = fakePad();
	return (...down: PadButton[]) => {
		pad.held.clear();
		for (const b of down) pad.held.add(b);
		overlay.pollPads(pad.now());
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
		const { gone, doc } = stubIntroDom();
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		overlay.dismiss();
		expect(onLaunch).not.toHaveBeenCalled();
		expect(gone()).toBe(true);
		expect(doc.body.dataset['intro']).toBe('flight');

		// Next frame before async city load finishes still reports phase 'title'.
		overlay.update('title', 'mouse');
		expect(gone()).toBe(true);
		expect(doc.body.dataset['intro']).toBe('flight');
	});
});

describe('a title that says why the last join came to nothing (#3344)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('keeps the line under the campaign button, with the steering hint, and launches as ever (#4495)', () => {
		const { prompt, click } = stubIntroDom();
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		overlay.say('Away.');
		expect(prompt.textContent).toBe('Away.');
		overlay.update('title', 'touch');
		expect(prompt.textContent).toBe('Away.\nDrag to steer');
		click();
		expect(onLaunch).toHaveBeenCalledTimes(1);
	});
});

describe('a joined city that could not load gives the title back (#2512)', () => {
	afterEach(() => vi.unstubAllGlobals());
	const FAILED = 'The city could not load.';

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
			const hold = pads(s.overlay);
			hold();
			hold('A');
		} else s[press]();
		expect(s.phaseAfterStep()).toBe('deck');
		s.click();
		s.space();
		expect(s.onLaunch).toHaveBeenCalledTimes(1);
	});

	it('shows the title and says why, whatever device is in use', () => {
		const s = stranded();
		expect(s.gone()).toBe(false);
		expect(s.root.attrs.has('inert')).toBe(false);
		expect(s.root.attrs.get('aria-hidden')).toBe('false');
		expect(s.doc.body.dataset['intro']).toBe('title');
		expect(s.prompt.textContent).toBe(FAILED);
		s.overlay.update('title', 'gamepad');
		expect(s.prompt.textContent).toBe(FAILED);
	});

	it('a button held since before the failure is not a launch', () => {
		const s = stranded();
		const hold = pads(s.overlay);
		s.overlay.dismiss();
		hold('A');
		s.overlay.restore(FAILED);
		hold('A');
		expect(s.phaseAfterStep()).toBe('title');
	});

	it('joining again after a failure hides the title again', () => {
		const s = stranded();
		s.overlay.dismiss();
		s.overlay.update('title', 'mouse');
		expect(s.gone()).toBe(true);
		s.click();
		s.space();
		expect(s.onLaunch).not.toHaveBeenCalled();
	});
});

describe('a gamepad behind an open dialog (#2509)', () => {
	afterEach(() => vi.unstubAllGlobals());

	function readyOverlay() {
		const { doc } = stubIntroDom();
		const dialog = doc.createElement('dialog');
		doc.body.append(dialog);
		const onLaunch = vi.fn();
		const overlay = createIntroOverlay(onLaunch);
		overlay.ready();
		return { dialog, onLaunch, overlay, hold: pads(overlay) };
	}

	it.each([
		['A', 'A'],
		['Start', 'start']
	] as const)(
		'%s does not launch while a dialog that is not the title’s is open',
		(_name, button) => {
			const { dialog, onLaunch, overlay, hold } = readyOverlay();
			dialog.showModal();
			hold(button);
			expect(onLaunch).not.toHaveBeenCalled();
			expect(overlay.consume()).toBe(false);
		}
	);

	it('a button held as the window closes is not a fresh press; the next one launches', () => {
		const { dialog, onLaunch, overlay, hold } = readyOverlay();
		dialog.showModal();
		hold('A');
		dialog.close();
		hold('A');
		expect(onLaunch).not.toHaveBeenCalled();
		hold();
		hold('A');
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
