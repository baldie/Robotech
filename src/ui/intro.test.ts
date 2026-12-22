import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIntroOverlay, launchPrompt } from './intro';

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

function stubIntroDom() {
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
		addEventListener: vi.fn(),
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
	vi.stubGlobal('window', { addEventListener: vi.fn() });
	return { classes, attrs, body, page };
}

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
