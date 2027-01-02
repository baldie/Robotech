/**
 * Where chat sits on a phone (#3364): the button with the Menu plates and the
 * open panel and log off the radar's place, whichever way the phone is held.
 * The page itself is measured by the `chat-button-*` shots (tools/shot).
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TOUCH_CONTROLS } from '../../../tools/visual/touchLayout';
import { createFlightInput } from '../../render/devices/flightInput';
import { mountChat } from './chat';

/** Just enough of an element to mount the panel on. */
class FakeEl {
	className = '';
	textContent = '';
	hidden = false;
	parent: FakeEl | null = null;
	children: FakeEl[] = [];
	style: Record<string, string> = {};
	listeners: Record<string, (() => void)[]> = {};
	classList = { add: () => {}, remove: () => {}, toggle: () => {} };
	ownerDocument: unknown = null;
	nav: FakeEl | null = null;
	constructor(readonly tag: string) {}
	setAttribute() {}
	focus() {}
	blur() {}
	addEventListener(type: string, fn: () => void) {
		(this.listeners[type] ??= []).push(fn);
	}
	append(...els: FakeEl[]) {
		for (const e of els) e.parent = this;
		this.children.push(...els);
	}
	prepend(...els: FakeEl[]) {
		for (const e of els) e.parent = this;
		this.children.unshift(...els);
	}
	replaceChildren(...els: FakeEl[]) {
		this.children = els;
	}
	remove() {
		if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
		this.parent = null;
	}
	querySelector(selector: string) {
		return selector === 'nav' ? this.nav : null;
	}
}

function mounted(touch: () => boolean) {
	const root = new FakeEl('body');
	const nav = new FakeEl('nav');
	const menu = new FakeEl('button');
	nav.append(menu);
	root.nav = nav;
	root.append(nav);
	root.ownerDocument = {
		createElement: (tag: string) => new FakeEl(tag),
		addEventListener: () => {},
		removeEventListener: () => {},
		querySelector: () => null,
		defaultView: null
	};
	const client = {
		chat: [],
		slowed: 0,
		say: () => {},
		phrase: () => {},
		typing: () => {}
	};
	const panel = mountChat({
		root: root as unknown as HTMLElement,
		client: client as never,
		refocus: () => {},
		touch
	});
	const buttons = (e: FakeEl) => e.children.filter((c) => c.className === 'mp-chat-open');
	return { root, nav, menu, panel, buttons };
}

describe("the phone's chat button (#3364)", () => {
	it('is one of the Menu plates, not a box of its own over the radar', () => {
		const { root, nav, menu, panel, buttons } = mounted(() => true);
		expect(buttons(root)).toHaveLength(0);
		expect(buttons(nav)).toHaveLength(1);
		expect(nav.children).toContain(menu);
		// It goes with the world, leaving the other plates.
		panel.dispose();
		expect(nav.children).toEqual([menu]);
	});

	it('is a touch control the layout check holds clear of the radar and every other', () => {
		expect(TOUCH_CONTROLS).toContain('.mp-chat-open');
		expect(TOUCH_CONTROLS).toContain('#radar');
	});
});

describe('the chat styles keep off the radar (#3364)', () => {
	const css = readFileSync(new URL('./chat.css', import.meta.url), 'utf8');
	const rule = (selector: string) =>
		css.split('}').find((r) => r.split('{')[0]!.trim().endsWith(selector)) ?? '';

	it('hangs the button under Menu upright, never pinned to the left edge', () => {
		expect(rule('.mp-chat-open')).toMatch(/right:\s*0/);
		expect(rule('.mp-chat-open')).not.toMatch(/left:/);
	});

	it('starts the log and the open field under the radar', () => {
		// #radar's own top and size (style.css): the panel's top is their sum and a gap.
		const page = readFileSync(new URL('../../style.css', import.meta.url), 'utf8');
		const radar = page.match(/\n#radar \{[^}]*\}/)![0];
		const size = radar.match(/height: (clamp\([^)]*\))/)![1]!;
		expect(rule('.mp-chat')).toMatch(/\ttop:/);
		expect(rule('.mp-chat')).toContain(size);
	});
});

describe('releases on-foot pointer lock when chat opens (#3757)', () => {
	afterEach(() => vi.unstubAllGlobals());

	it('exits pointer lock so quick phrases and the field can be clicked on foot', () => {
		const canvas = Object.assign(new EventTarget(), {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
			focus() {
				doc.activeElement = canvas;
			},
			requestPointerLock() {
				doc.pointerLockElement = canvas;
				doc.dispatchEvent(new Event('pointerlockchange'));
				return Promise.resolve();
			}
		});
		const doc = Object.assign(new EventTarget(), {
			activeElement: canvas as unknown,
			hidden: false,
			hasFocus: () => true,
			pointerLockElement: null as unknown,
			exitPointerLock: vi.fn(() => {
				doc.pointerLockElement = null;
				doc.dispatchEvent(new Event('pointerlockchange'));
			}),
			createElement: (tag: string) => new FakeEl(tag),
			querySelector: () => null,
			defaultView: null
		});
		vi.stubGlobal('document', doc);
		vi.stubGlobal('window', new EventTarget());
		vi.stubGlobal('navigator', { getGamepads: () => [] });
		vi.stubGlobal('Node', FakeEl);

		const root = new FakeEl('body');
		root.ownerDocument = doc;
		const input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		const refocus = vi.fn(() => canvas.focus());
		const panel = mountChat({
			root: root as unknown as HTMLElement,
			client: { chat: [], slowed: 0, say: () => {}, phrase: () => {}, typing: () => {} } as never,
			refocus,
			touch: () => false
		});

		input.setMode('foot');
		expect(doc.pointerLockElement).toBe(canvas);

		panel.show();
		expect(doc.pointerLockElement).toBeNull();
		expect(doc.exitPointerLock).toHaveBeenCalledTimes(1);

		// Closing via focusout (e.g. clicking Menu) passes reclaim=false so pointer lock does not hijack the click (#4585).
		const chatSection = root.children.find((c) => c.className === 'mp-chat')!;
		for (const fn of chatSection.listeners['focusout'] ?? [])
			(fn as (e: { relatedTarget: null }) => void)({ relatedTarget: null });
		expect(refocus).toHaveBeenLastCalledWith(false);

		panel.dispose();
		input.dispose();
	});
});
