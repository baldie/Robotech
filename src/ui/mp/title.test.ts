/**
 * The title (#4495), written first: index.html's own markup, the overlay that
 * adopts it and the server list, gone through from start to finish with a
 * keyboard alone, a gamepad alone and a finger alone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIntroOverlay } from '../intro';
import { FakeDoc, fakePad, firstPaint, key, tap, type El, type PadButton } from './fakePage.checks';
import { mountTitleJoin, type JoinedWorld } from './titleJoin';

class FakeSocket {
	static OPEN = 1;
	static made: FakeSocket[] = [];
	readyState = 0;
	closed = false;
	sent: Record<string, unknown>[] = [];
	private listeners = new Map<string, ((e: unknown) => void)[]>();
	constructor() {
		FakeSocket.made.push(this);
	}
	addEventListener(type: string, l: (e: unknown) => void) {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
	}
	send(text: string) {
		this.sent.push(JSON.parse(text));
	}
	close() {
		this.closed = true;
	}
	emit(type: string, data?: unknown) {
		for (const l of this.listeners.get(type) ?? []) l({ data: JSON.stringify(data) });
	}
}

const WAITING = { id: 'w1', biome: 'City', wave: 1, playing: 2, seats: 8, taken: [], lobby: true };
const PLAYING = { ...WAITING, id: 'w2', wave: 3, playing: 4, lobby: undefined };
const LATE = { ...PLAYING, id: 'w3', wave: 9 };
const OFFERS = [{ biome: 'City', create: 'city' }, { biome: 'Earth' }];
const REFRESH_MS = 3100;
const NEW = 'Start a new server';

let doc: FakeDoc;
beforeEach(() => {
	vi.useFakeTimers();
	FakeSocket.made = [];
	doc = new FakeDoc();
	vi.stubGlobal('document', doc);
	vi.stubGlobal('window', { addEventListener() {} });
	vi.stubGlobal('sessionStorage', undefined);
	vi.stubGlobal('WebSocket', FakeSocket);
	vi.stubGlobal('requestIdleCallback', undefined);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

/** The title up and its list answered, unless `worlds` is null: then nobody answers. */
async function title(worlds: object[] | null = [WAITING, PLAYING], ready = true) {
	const intro = firstPaint(doc);
	const launched = vi.fn();
	const joins: JoinedWorld[] = [];
	const serve = (next: object[] | null) =>
		vi.stubGlobal('fetch', async () => {
			if (!next) throw new TypeError('Failed to fetch');
			return { ok: true, json: async () => ({ worlds: next, offers: OFFERS }) };
		});
	serve(worlds);
	const overlay = createIntroOverlay(launched);
	if (ready) overlay.ready();
	const kept = new Map([['robotech.name', 'AB']]);
	mountTitleJoin({
		serverUrl: 'ws://localhost:1',
		introRoot: intro as never,
		marker: overlay.marker,
		storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
		initialWorld: null,
		shared: true,
		waves: true,
		onJoin: (j) => joins.push(j),
		onPlaySinglePlayer: () => overlay.launch()
	});
	const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
	await wait(10);
	const pad = fakePad();
	overlay.pollPads(pad.now());
	const press = (...buttons: PadButton[]) => {
		for (const b of buttons) {
			pad.held.add(b);
			overlay.pollPads(pad.now());
			pad.held.delete(b);
			overlay.pollPads(pad.now());
		}
	};
	/** The marker as the player sees it: shown, and on what says this. Null while it is out. */
	const on = () => (doc.body.dataset['marker'] === 'on' ? doc.activeElement!.said : null);
	const reach = (step: () => void, text: string) => {
		for (let i = 0; i < 9 && !doc.activeElement!.said.includes(text); i++) step();
		expect(on()).toContain(text);
	};
	const answer = () => {
		const ws = FakeSocket.made.at(-1)!;
		ws.emit('open');
		const hello = ws.sent.find((m) => m['kind'] === 'hello');
		ws.emit('message', { kind: 'welcome', v: 1, you: 1, tick: 0, roster: [], seed: 5 });
		return hello;
	};
	const window = () => doc.body.querySelectorAll('dialog').find((d) => d.open) ?? null;
	const again = async (next: object[] | null) => {
		serve(next);
		await wait(REFRESH_MS);
	};
	return { intro, overlay, launched, joins, kept, pad, press, on, reach, answer, window, again };
}
/** A finger on the button that says `text`, which has to be there to touch. */
function touch(root: El, text: string) {
	const button = root.button(text);
	expect(button, text).not.toBeNull();
	tap(button!);
}

describe('the whole way with one way in (#4495)', () => {
	it('a keyboard alone: a new server in the city', async () => {
		const t = await title();
		t.reach(() => key(doc, 'ArrowDown'), NEW);
		key(doc, 'Enter');
		expect(t.on()).toContain('City');
		key(doc, 'Enter');
		expect(t.answer()).toMatchObject({ name: 'AB', create: 'city' });
		expect(t.joins).toHaveLength(1);
		expect(t.launched).not.toHaveBeenCalled();
	});

	it('a keyboard alone: a game that is on, with a name typed and a colour', async () => {
		const t = await title();
		t.reach(() => key(doc, 'ArrowDown'), 'wave 3');
		key(doc, 'Enter');
		expect(t.on()).toBe('Join');
		t.reach(() => key(doc, 'ArrowUp'), 'red');
		t.reach(() => key(doc, 'ArrowRight'), 'green');
		key(doc, 'Enter');
		key(doc, 'ArrowUp');
		expect(doc.activeElement!.id).toBe('mp-join-name');
		key(doc, 'C');
		key(doc, 'Enter');
		expect(t.answer()).toMatchObject({ name: 'ABC', world: 'w2', colour: expect.any(String) });
		expect(t.joins).toHaveLength(1);
	});

	it('a gamepad alone: a new server in the city', async () => {
		const t = await title();
		t.reach(() => t.press('down'), NEW);
		t.press('A');
		expect(t.on()).toContain('City');
		t.press('A');
		expect(t.answer()).toMatchObject({ create: 'city' });
		expect(t.joins).toHaveLength(1);
		expect(t.launched).not.toHaveBeenCalled();
	});

	it('a gamepad alone: a game that is on, its name turned letter by letter', async () => {
		const t = await title();
		t.reach(() => t.press('down'), 'wave 3');
		t.press('A');
		expect(t.on()).toBe('Join');
		t.press('up', 'up');
		expect(doc.activeElement!.id).toBe('mp-join-name');
		// A takes hold, at the end; one letter on, turned twice; A lets go.
		t.press('A', 'up', 'up', 'A');
		t.press('down', 'down');
		t.reach(() => t.press('right'), 'Join');
		t.press('A');
		expect(t.answer()).toMatchObject({ name: 'ABB', world: 'w2' });
		expect(t.joins).toHaveLength(1);
	});

	it('a finger alone: a new server, and a game that is on', async () => {
		const t = await title();
		touch(t.intro, NEW);
		touch(t.window()!, 'Back');
		touch(t.intro, NEW);
		touch(t.window()!, 'City');
		expect(t.answer()).toMatchObject({ create: 'city' });
		expect(t.joins).toHaveLength(1);
		expect(t.on()).toBeNull();
	});
});

describe('single player is one press away (#4495)', () => {
	it.each(['Space', 'Enter', 'A', 'Start', 'finger'])('%s, as the page opens', async (how) => {
		const t = await title(null);
		if (how === 'finger') touch(t.intro, 'Single player campaign');
		else if (how === 'A') t.press('A');
		else if (how === 'Start') t.press('start');
		else key(doc, how === 'Space' ? ' ' : 'Enter', how);
		expect(doc.body.querySelector('#campaign')).not.toBeNull();
		expect(t.launched).toHaveBeenCalledTimes(1);
		expect(t.overlay.consume()).toBe(true);
	});

	it('a click anywhere else on the title starts nothing', async () => {
		const t = await title();
		t.intro.click();
		expect(t.launched).not.toHaveBeenCalled();
	});

	it('a press before the models are in starts nothing, and the next one does', async () => {
		const t = await title([], false);
		const button = t.intro.querySelector('#campaign');
		expect(button?.getAttribute('aria-disabled')).toBe('true');
		button!.click();
		expect(t.launched).not.toHaveBeenCalled();
		t.overlay.ready();
		expect(button!.getAttribute('aria-disabled')).toBe('false');
		t.press('A');
		expect(t.launched).toHaveBeenCalledTimes(1);
	});
});

describe('the marker (#4495)', () => {
	it('starts on the campaign, and goes down the list and round', async () => {
		const t = await title();
		const seen = [t.on()];
		for (let i = 0; i < 5; i++) {
			t.press('down');
			seen.push(t.on());
		}
		expect(seen.map((s) => s?.split(' · ').slice(0, 2).join(' · '))).toEqual([
			'Single player campaign',
			'City · In lobby',
			'City · wave 3',
			`+ ${NEW}`,
			'Top scores',
			'Single player campaign'
		]);
	});

	it('is out while the mouse or a finger is in use, and back at the next key or pad press', async () => {
		const t = await title();
		for (const how of ['move', 'finger'] as const) {
			t.press('down');
			const was = t.on();
			expect(was).not.toBeNull();
			if (how === 'move') t.intro.fire('pointermove', { pointerType: 'mouse', movementX: 3 });
			else t.intro.fire('pointerdown', { pointerType: 'touch' });
			expect(t.on()).toBeNull();
			key(doc, 'Shift');
			expect(t.on()).toBe(was);
		}
	});

	it('stays on its server as the list fills and changes order', async () => {
		const t = await title([PLAYING]);
		t.press('down');
		expect(t.on()).toContain('wave 3');
		await t.again([LATE, WAITING, PLAYING]);
		expect(t.on()).toContain('wave 3');
		t.press('down');
		expect(t.on()).toContain('wave 9');
	});

	it('goes to the nearest one left when its server goes', async () => {
		const t = await title([WAITING, PLAYING, LATE]);
		t.press('down', 'down');
		expect(t.on()).toContain('wave 3');
		await t.again([WAITING, LATE]);
		expect(t.on()).toContain('wave 9');
		await t.again([WAITING]);
		expect(t.on()).toContain(NEW);
	});

	it('is on something again after a click on nothing', async () => {
		const t = await title();
		t.press('down');
		const was = t.on();
		expect(was).toContain('In lobby');
		doc.activeElement!.blur();
		t.press();
		t.overlay.pollPads(t.pad.now());
		expect(t.on()).toBe(was);
	});
});

describe('Tab on the title (#4495)', () => {
	it('past the last thing comes round to the campaign, not back to where it left', async () => {
		const t = await title();
		t.press('up');
		expect(t.on()).toBe('Top scores');
		// The game's canvas is next in the page, behind the title.
		const canvas = doc.createElement('canvas');
		doc.body.append(canvas);
		canvas.focus();
		t.overlay.pollPads(t.pad.now());
		expect(t.on()).toBe('Single player campaign');
	});

	it('past the end of a window is left to go on round it, not pulled back to the end', async () => {
		const t = await title();
		t.reach(() => t.press('down'), NEW);
		t.press('A', 'down');
		expect(t.on()).toBe('Back');
		// The browser takes the focus off the last button, and frames go by before the next Tab.
		key(doc, 'Tab');
		doc.activeElement!.blur();
		t.overlay.pollPads(t.pad.now());
		expect(doc.activeElement).toBe(doc.body);
		// Anything but Tab picks it up where it was.
		t.press('up');
		expect(t.on()).toContain('City');
	});
});

describe('a new server asks for one thing (#4495)', () => {
	it('Earth is coming soon and cannot be picked; B and Esc go back to where they were', async () => {
		const t = await title();
		for (const back of [() => t.press('B'), () => key(doc, 'Escape')]) {
			t.reach(() => t.press('down'), NEW);
			t.press('A');
			expect(t.window()?.button('Earth')?.disabled).toBe(true);
			expect(t.window()!.button('Earth')!.said).toContain('oming soon');
			t.press('down');
			expect(t.on()).toBe('Back');
			back();
			expect(t.window()).toBeNull();
			expect(t.on()).toContain(NEW);
		}
		expect(t.launched).not.toHaveBeenCalled();
	});

	it('the A that leaves the window is not one on the title behind it', async () => {
		const t = await title();
		t.reach(() => t.press('down'), NEW);
		t.press('A', 'down');
		expect(t.on()).toBe('Back');
		t.pad.held.add('A');
		for (let i = 0; i < 3; i++) t.overlay.pollPads(t.pad.now());
		expect(t.window()).toBeNull();
		expect(FakeSocket.made.some((s) => s.sent.some((m) => m['kind'] === 'hello'))).toBe(false);
	});

	it('a held Enter opens the choice and picks nothing in it', async () => {
		const t = await title();
		t.reach(() => key(doc, 'ArrowDown'), NEW);
		key(doc, 'Enter');
		expect(t.window()).not.toBeNull();
		const held = doc.activeElement!.fire('keydown', { key: 'Enter', code: 'Enter', repeat: true });
		expect(held.defaultPrevented).toBe(true);
	});

	it('while the server is asked nothing else can be started, and B takes the asking back', async () => {
		const t = await title();
		t.reach(() => t.press('down'), NEW);
		t.press('A', 'A');
		const asked = FakeSocket.made.at(-1)!;
		t.press('up', 'up', 'up', 'A', 'start');
		expect(t.launched).not.toHaveBeenCalled();
		t.press('B');
		expect(asked.closed).toBe(true);
		expect(t.on()).toContain(NEW);
	});
});

describe('the list is never waited for, nor hidden (#4495)', () => {
	const shown = (intro: El) => ({
		label: intro.querySelector('.mp-row-label')?.said,
		spins: intro.querySelector('.mp-spinner')?.hidden === false,
		start: intro.button(NEW)?.disabled === false
	});

	it('spins until the server answers, then lists them with a new one last', async () => {
		const t = await title();
		expect(shown(firstPaint(new FakeDoc()))).toEqual({
			label: 'Multiplayer',
			spins: true,
			start: false
		});
		expect(shown(t.intro)).toEqual({ label: 'Multiplayer', spins: false, start: true });
		expect(t.intro.querySelectorAll('button').map((b) => b.said)).toEqual([
			'Single player campaign',
			'City · In lobby · 2/8 · 0 ms',
			'City · wave 3 · 4/8 · 0 ms',
			`+ ${NEW}`,
			'Top scores'
		]);
	});

	it('with none found a new one is still on offer', async () => {
		const t = await title([]);
		expect(shown(t.intro)).toEqual({ label: 'Multiplayer', spins: false, start: true });
	});

	it('out of reach it says so, a new one cannot be pressed, and it keeps trying', async () => {
		const t = await title(null);
		expect(shown(t.intro)).toEqual({ label: 'Multiplayer', spins: true, start: false });
		await t.again(null);
		expect(shown(t.intro)).toEqual({ label: 'Multiplayer offline', spins: false, start: false });
		await t.again([PLAYING]);
		expect(shown(t.intro)).toEqual({ label: 'Multiplayer', spins: false, start: true });
		expect(t.intro.button('wave 3')).not.toBeNull();
	});

	it('one answer missed changes nothing, and the marker stays where it was', async () => {
		const t = await title();
		t.press('down', 'down');
		expect(t.on()).toContain('wave 3');
		await t.again(null);
		expect(t.on()).toContain('wave 3');
		await t.again(null);
		// The servers are gone, and the new one cannot be had: the marker goes to the nearest button left.
		expect(t.on()).toBe('Top scores');
	});

	it('a full one is locked, and the marker goes past it', async () => {
		const t = await title([{ ...WAITING, playing: 8 }, PLAYING]);
		expect(t.intro.button('full')?.disabled).toBe(true);
		t.press('down');
		expect(t.on()).toContain('wave 3');
	});
});
