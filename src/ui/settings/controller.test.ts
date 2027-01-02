import { beforeEach, describe, expect, it } from 'vitest';
import {
	createEntryGate,
	createMenuController,
	createMenuFocus,
	menuMayOpen,
	type MenuVia
} from './controller';

/** A <dialog> as far as the controller sees one: open, showModal, close → 'close'. */
class FakeDialog extends EventTarget {
	open = false;
	showModal() {
		if (this.open) throw new Error('already open');
		this.open = true;
	}
	close() {
		if (!this.open) return;
		this.open = false;
		this.dispatchEvent(new Event('close'));
	}
}

function key(code: string, fields: Partial<KeyboardEvent> = {}) {
	return Object.assign(new Event('keydown', { cancelable: true }), {
		code,
		repeat: false,
		shiftKey: false,
		...fields
	});
}
function pad(pressed: number[] = []) {
	return {
		connected: true,
		mapping: 'standard',
		axes: [0, 0, 0, 0],
		buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: 0 }))
	} as unknown as Gamepad;
}

let clock: number;
let dialog: FakeDialog;
let win: EventTarget;
let log: string[];
let allowed: (via: MenuVia) => boolean;
let menu: ReturnType<typeof createMenuController>;

beforeEach(() => {
	clock = 1000;
	dialog = new FakeDialog();
	win = new EventTarget();
	log = [];
	allowed = () => true;
	menu = createMenuController({
		dialog,
		win,
		now: () => clock,
		canOpen: (via) => allowed(via),
		onOpen: () => log.push('open'),
		onClose: () => log.push('close'),
		focus: {
			first: () => log.push('focus first'),
			move: (to) => log.push('move ' + to),
			activate: () => log.push('activate'),
			trapTab: () => log.push('tab')
		}
	});
});

describe('the settings menu controller (#128)', () => {
	it('opens on Esc, focuses the first control, and closes on the next Esc', () => {
		const press = key('Escape');
		win.dispatchEvent(press);
		expect(press.defaultPrevented).toBe(true);
		expect(menu.open).toBe(true);
		expect(log).toEqual(['open', 'focus first']);
		clock += 400;
		const again = key('Escape');
		win.dispatchEvent(again);
		// Prevented, so the browser raises no close request of its own as well.
		expect(again.defaultPrevented).toBe(true);
		expect(menu.open).toBe(false);
		expect(log.at(-1)).toBe('close');
	});

	it('takes one press once: within 250 ms a second Esc neither closes nor reopens', () => {
		win.dispatchEvent(key('Escape'));
		clock += 100;
		win.dispatchEvent(key('Escape'));
		expect(menu.open).toBe(true);
		clock += 200;
		win.dispatchEvent(key('Escape'));
		expect(menu.open).toBe(false);
		clock += 100;
		win.dispatchEvent(key('Escape'));
		expect(menu.open).toBe(false);
		clock += 300;
		win.dispatchEvent(key('Escape'));
		expect(menu.open).toBe(true);
	});

	it('leaves Esc typed in a text field to the field: the chat line closes, the menu stays shut (#2239)', () => {
		const typed = key('Escape');
		const field = { tagName: 'INPUT', matches: (sel: string) => sel.includes('input') };
		Object.defineProperty(typed, 'target', { value: field });
		win.dispatchEvent(typed);
		expect(menu.open).toBe(false);
		expect(typed.defaultPrevented).toBe(false);
		// Anywhere else it still opens.
		win.dispatchEvent(key('Escape'));
		expect(menu.open).toBe(true);
	});

	it('is still up for the rest of the frame whose press closed it (#3029)', () => {
		// A browser fires a dialog's `close` later, not inside `close()`.
		let closed = () => {};
		dialog.close = () => {
			dialog.open = false;
			closed = () => dialog.dispatchEvent(new Event('close'));
		};
		menu.show('button');
		expect(menu.up).toBe(true);
		menu.pollPads([pad([1])]);
		expect(menu.open).toBe(false);
		// The same press is a replay's (main.ts): it must find the menu up.
		expect(menu.up).toBe(true);
		closed();
		expect(menu.up).toBe(false);
	});

	it('ignores a held Esc (key repeat)', () => {
		win.dispatchEvent(key('Escape', { repeat: true }));
		expect(menu.open).toBe(false);
	});

	it('answers a close request (cancel) by preventing it and hiding itself', () => {
		menu.show('button');
		clock += 400;
		const cancel = new Event('cancel', { cancelable: true });
		dialog.dispatchEvent(cancel);
		expect(cancel.defaultPrevented).toBe(true);
		expect(menu.open).toBe(false);
		expect(log).toEqual(['open', 'focus first', 'close']);
	});

	it('ignores a cancel that bubbles up from a child (a dismissed file picker)', () => {
		menu.show('button');
		clock += 400;
		const cancel = new Event('cancel', { cancelable: true });
		Object.defineProperty(cancel, 'target', { value: new EventTarget() });
		dialog.dispatchEvent(cancel);
		expect(menu.open).toBe(true);
		expect(log).toEqual(['open', 'focus first']);
	});

	it('reports every way out through onClose, even a close it did not start', () => {
		menu.show('button');
		dialog.close();
		expect(log.at(-1)).toBe('close');
	});

	it('does not open where canOpen says no', () => {
		allowed = () => false;
		win.dispatchEvent(key('Escape'));
		menu.show('button');
		menu.pollPads([pad([9])]);
		expect(menu.open).toBe(false);
		expect(log).toEqual([]);
	});

	it('moves focus with the arrow keys and wraps Tab while open, and leaves them alone when shut', () => {
		win.dispatchEvent(key('ArrowDown'));
		win.dispatchEvent(key('Tab'));
		expect(log).toEqual([]);
		menu.show('button');
		const down = key('ArrowDown');
		win.dispatchEvent(down);
		expect(down.defaultPrevented).toBe(true);
		win.dispatchEvent(key('ArrowUp'));
		win.dispatchEvent(key('Tab'));
		expect(log.slice(2)).toEqual(['move down', 'move up', 'tab']);
	});

	it('opens and closes from a pad: Start opens, D-pad moves, A activates, B closes', () => {
		menu.pollPads([pad([9])]);
		expect(menu.open).toBe(true);
		// Start still held: not a second press, so it cannot close what it opened.
		menu.pollPads([pad([9])]);
		expect(menu.open).toBe(true);
		menu.pollPads([pad()]);
		menu.pollPads([pad([13])]);
		menu.pollPads([pad([0])]);
		menu.pollPads([pad([1])]);
		expect(menu.open).toBe(false);
		expect(log).toEqual(['open', 'focus first', 'move down', 'activate', 'close']);
	});

	it('closes on Start too, once released and pressed again', () => {
		menu.pollPads([pad([9])]);
		menu.pollPads([pad()]);
		menu.pollPads([pad([9])]);
		expect(menu.open).toBe(false);
	});

	it('asks canOpen for the pad separately, so Start can stay the replay at the end of a run', () => {
		allowed = (via) => via !== 'pad';
		menu.pollPads([pad([9])]);
		expect(menu.open).toBe(false);
		win.dispatchEvent(key('Escape'));
		expect(menu.open).toBe(true);
	});

	it('calls onResume synchronously inside the close gesture, never on End run, and never twice (#4585)', () => {
		const events: string[] = [];
		let fireClose = () => {};
		const asyncDialog = new FakeDialog();
		asyncDialog.close = () => {
			if (!asyncDialog.open) return;
			asyncDialog.open = false;
			fireClose = () => asyncDialog.dispatchEvent(new Event('close'));
		};
		const w = new EventTarget();
		const m = createMenuController({
			dialog: asyncDialog,
			win: w,
			now: () => clock,
			canOpen: () => true,
			onOpen: () => events.push('open'),
			onClose: () => events.push('close'),
			onResume: () => events.push(`resume:${asyncDialog.open}`),
			focus: { first() {}, move() {}, activate() {}, trapTab() {} }
		});
		// Resume button / hide(): onResume fires right after dialog.close() (before async close event).
		m.show('button');
		m.hide();
		expect(events).toEqual(['open', 'resume:false']);
		fireClose();
		expect(events).toEqual(['open', 'resume:false', 'close']);

		// Esc close: onResume fires synchronously inside keydown.
		events.length = 0;
		clock += 400;
		w.dispatchEvent(key('Escape'));
		clock += 400;
		w.dispatchEvent(key('Escape'));
		expect(events).toEqual(['open', 'resume:false']);
		fireClose();
		expect(events).toEqual(['open', 'resume:false', 'close']);

		// Gamepad B close: onResume fires once too.
		events.length = 0;
		m.show('pad');
		m.pollPads([pad([1])]);
		expect(events).toEqual(['open', 'resume:false']);
		fireClose();
		expect(events).toEqual(['open', 'resume:false', 'close']);

		// End run: hide('end') never calls onResume.
		events.length = 0;
		m.show('button');
		m.hide('end');
		fireClose();
		expect(events).toEqual(['open', 'close']);

		// External dialog.close() still calls onResume once when close fires.
		events.length = 0;
		m.show('button');
		asyncDialog.close();
		fireClose();
		expect(events).toEqual(['open', 'close', 'resume:false']);
	});
});

describe('menuMayOpen (#128: the first ten seconds stay as they were)', () => {
	it('stays shut on the title, the deck and the launch', () => {
		for (const intro of ['title', 'deck', 'launch'])
			for (const via of ['key', 'pad', 'button'] as const)
				expect(menuMayOpen(intro, false, via)).toBe(false);
	});
	it('opens in flight, with or without the intro', () => {
		for (const via of ['key', 'pad', 'button'] as const) {
			expect(menuMayOpen('flight', false, via)).toBe(true);
			expect(menuMayOpen(undefined, false, via)).toBe(true);
		}
	});
	it('at the end of a run, opens from the keyboard and button but not Start, which is the replay', () => {
		expect(menuMayOpen('flight', true, 'key')).toBe(true);
		expect(menuMayOpen('flight', true, 'button')).toBe(true);
		expect(menuMayOpen('flight', true, 'pad')).toBe(false);
	});
	it('stays shut while the high-score name entry is up, by any way (#3222)', () => {
		for (const via of ['key', 'pad', 'button'] as const)
			expect(menuMayOpen('flight', false, via, true)).toBe(false);
	});
});

describe('createMenuFocus', () => {
	function targets(names: string[], log: string[]) {
		return names.map((name) => ({
			name,
			focus: () => log.push('focus ' + name),
			click: () => log.push('click ' + name)
		}));
	}
	it('A presses the focused control, or focuses the first when focus is elsewhere', () => {
		const log: string[] = [];
		const list = targets(['pitch', 'wheel', 'resume'], log);
		let active: unknown = list[1];
		const focus = createMenuFocus(
			() => list,
			() => active
		);
		focus.activate();
		active = { name: 'body' };
		focus.activate();
		expect(log).toEqual(['click wheel', 'focus pitch']);
	});
	it('moves and wraps, and Tab wraps at both ends', () => {
		const log: string[] = [];
		const list = targets(['a', 'b', 'c'], log);
		let active: unknown = list[2];
		const focus = createMenuFocus(
			() => list,
			() => active
		);
		focus.move('down');
		active = list[0];
		focus.move('up');
		const back = { shiftKey: true, preventDefault: () => log.push('prevented') };
		focus.trapTab(back);
		active = list[2];
		focus.trapTab({ shiftKey: false, preventDefault: () => log.push('prevented') });
		active = list[1];
		focus.trapTab({ shiftKey: false, preventDefault: () => log.push('prevented') });
		expect(log).toEqual(['focus a', 'focus c', 'prevented', 'focus c', 'prevented', 'focus a']);
	});
});

describe('the name entry holds the menu shut (#3222)', () => {
	/** A name entry that closes on Start (button 9), as `nameEntry.pollPads` does. */
	function entryOf() {
		const entry = {
			open: true,
			pollPads(pads: readonly (Gamepad | null)[]) {
				if (entry.open && pads.some((p) => p?.buttons[9]?.pressed)) entry.open = false;
			}
		};
		return entry;
	}
	function build(entry: { open: boolean; pollPads(p: readonly (Gamepad | null)[]): void }) {
		const gate = createEntryGate(entry);
		const w = new EventTarget();
		const d = new FakeDialog();
		const m = createMenuController({
			dialog: d,
			win: w,
			now: () => clock,
			canOpen: (via) => menuMayOpen('flight', false, via, gate.up()),
			onOpen: () => {},
			onClose: () => {},
			focus: { first() {}, move() {}, activate() {}, trapTab() {} }
		});
		return { gate, w, d, m };
	}
	it('Esc on a button while the entry is up does not open the menu', () => {
		const { w, d } = build(entryOf());
		clock += 1000;
		const esc = key('Escape');
		Object.defineProperty(esc, 'target', { value: { closest: () => null } });
		w.dispatchEvent(esc);
		expect(d.open).toBe(false);
	});
	it('Start that closes the entry does not open the menu, that frame or while held', () => {
		const entry = entryOf();
		const { gate, d, m } = build(entry);
		clock += 1000;
		gate.frame([pad([9])], m);
		expect(entry.open).toBe(false);
		expect(d.open).toBe(false);
		clock += 16;
		gate.frame([pad([9])], m);
		expect(d.open).toBe(false);
		// Let go, then a fresh press opens it.
		gate.frame([pad()], m);
		clock += 1000;
		gate.frame([pad([9])], m);
		expect(d.open).toBe(true);
	});
});
