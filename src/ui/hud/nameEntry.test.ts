/**
 * The high score's name entry opens on the name you joined multiplayer with
 * (#1589, #3224): the title's join window saves it under `robotech.name`
 * (core/net/mp/worlds), so a store holding only that key must fill the field.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NAME_STORAGE_KEY, saveName } from '../../core/net/mp/worlds';
import { createFlightInput } from '../../render/devices/flightInput';
import { createNameEntry, scoreLine } from './nameEntry';

describe('a score in a line (#4494)', () => {
	it('is the points, the foes brought down and the time', () => {
		expect(scoreLine({ score: 12_034, kills: 12, ms: 185_000 })).toBe(
			'12,034 points · 12 down · 3:05'
		);
	});
});

/** Just enough of an element for the dialog. */
class FakeEl {
	hidden = false;
	value = '';
	textContent = '';
	className = '';
	id = '';
	type = '';
	htmlFor = '';
	maxLength = 0;
	autocomplete = '';
	spellcheck = true;
	selectionStart: number | null = 0;
	dataset: Record<string, string> = {};
	children: FakeEl[] = [];
	readonly classList = { add: () => {}, remove: () => {} };
	setAttribute() {}
	removeAttribute() {}
	addEventListener() {}
	append(...els: FakeEl[]) {
		this.children.push(...els);
	}
	focus() {}
	select() {}
	setSelectionRange() {}
}

function fakeStorage(initial: Record<string, string>): Storage {
	const map = new Map(Object.entries(initial));
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v),
		removeItem: (k: string) => void map.delete(k),
		clear: () => map.clear(),
		key: () => null,
		get length() {
			return map.size;
		}
	};
}

function openWith(stored: Record<string, string>): string {
	const made: FakeEl[] = [];
	vi.stubGlobal('localStorage', fakeStorage(stored));
	vi.stubGlobal('document', {
		createElement: () => {
			const e = new FakeEl();
			made.push(e);
			return e;
		},
		body: new FakeEl(),
		activeElement: null
	});
	const entry = createNameEntry(new FakeEl() as unknown as HTMLElement, {
		saved: async () => null,
		skipped: () => {}
	});
	entry.show({ score: 1200, kills: 3, ms: 65_000 });
	const field = made.find((e) => e.type === 'text');
	if (!field) throw new Error('no name field was made');
	return field.value;
}

afterEach(() => vi.unstubAllGlobals());

describe('name entry pre-fill (#3224)', () => {
	it('the title join window stores the name under the key the entry reads', () => {
		const store = fakeStorage({});
		saveName(store, 'Rick');
		expect(store.getItem(NAME_STORAGE_KEY)).toBe('Rick');
	});

	it('the entry reads the same key the join window writes', () => {
		const store = fakeStorage({});
		saveName(store, 'Rick');
		expect(NAME_STORAGE_KEY).toBe('robotech.name');
		expect(store.getItem(NAME_STORAGE_KEY)).toBe('Rick');
		expect(openWith({ [NAME_STORAGE_KEY]: 'Rick' })).toBe('Rick');
	});

	it('opens on the name stored only by the title join window', () => {
		expect(openWith({ [NAME_STORAGE_KEY]: 'Rick' })).toBe('Rick');
	});

	it('the joined name wins over an older high-score name', () => {
		expect(openWith({ [NAME_STORAGE_KEY]: 'Rick', 'robotech.hiscore.name': 'OldName' })).toBe(
			'Rick'
		);
	});

	it('with no joined name it falls back to the last high-score name', () => {
		expect(openWith({ 'robotech.hiscore.name': 'OldName' })).toBe('OldName');
	});
});

describe('releases on-foot pointer lock when high-score name entry opens (#3757)', () => {
	it('exits pointer lock so Save and Skip can be clicked after dying on foot', () => {
		const made: FakeEl[] = [];
		const listeners = new Map<FakeEl, Map<string, () => void>>();
		const canvas = Object.assign(new EventTarget(), {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
			focus() {
				page.activeElement = canvas;
			},
			requestPointerLock() {
				page.pointerLockElement = canvas;
				page.dispatchEvent(new Event('pointerlockchange'));
				return Promise.resolve();
			}
		});
		const page = Object.assign(new EventTarget(), {
			activeElement: canvas as unknown,
			hidden: false,
			hasFocus: () => true,
			pointerLockElement: null as unknown,
			exitPointerLock: vi.fn(() => {
				page.pointerLockElement = null;
				page.dispatchEvent(new Event('pointerlockchange'));
			}),
			createElement: () => {
				const e = new FakeEl();
				e.addEventListener = (type?: string, fn?: () => void) => {
					if (!type || !fn) return;
					let map = listeners.get(e);
					if (!map) {
						map = new Map();
						listeners.set(e, map);
					}
					map.set(type, fn);
				};
				made.push(e);
				return e;
			},
			body: new FakeEl()
		});
		vi.stubGlobal('localStorage', fakeStorage({}));
		vi.stubGlobal('document', page);
		vi.stubGlobal('window', new EventTarget());
		vi.stubGlobal('navigator', { getGamepads: () => [] });

		const input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		const skipped = vi.fn();
		const entry = createNameEntry(new FakeEl() as unknown as HTMLElement, {
			saved: async () => null,
			skipped
		});

		input.setMode('foot');
		expect(page.pointerLockElement).toBe(canvas);

		entry.show({ score: 5000, kills: 10, ms: 90_000 });
		expect(page.pointerLockElement).toBeNull();
		expect(page.exitPointerLock).toHaveBeenCalledTimes(1);

		const skipBtn = made.find((e) => e.dataset['choice'] === 'skip')!;
		listeners.get(skipBtn)!.get('click')!();
		expect(skipped).toHaveBeenCalledTimes(1);

		input.dispose();
	});
});
