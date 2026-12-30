import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createCustomMusic } from '../customMusic';
import { mountCustomMusic } from './customMusic';
import {
	CUSTOM_MUSIC_FLAG_KEY,
	createBrowserCustomMusicStorage,
	type CustomMusicStorage
} from '../customMusicStore';
import { ACTIVE_MUSIC_MOMENTS } from '../../core/audio/customMusic';

/** Minimal DOM-like element tree to test Settings UI without a browser. */
class FakeEl extends EventTarget {
	hidden = false;
	disabled = false;
	textContent = '';
	className = '';
	value = '';
	type = '';
	accept = '';
	tabIndex = 0;
	files: File[] | null = null;
	focused = false;
	clicked = 0;
	children: FakeEl[] = [];
	attrs = new Map<string, string>();
	webkitdirectory = true;

	constructor(
		readonly tagName: string,
		public id = ''
	) {
		super();
	}
	setAttribute(name: string, value: string) {
		this.attrs.set(name, value);
	}
	getAttribute(name: string): string | null {
		return this.attrs.get(name) ?? null;
	}
	append(...nodes: FakeEl[]) {
		this.children.push(...nodes);
	}
	replaceChildren(...nodes: FakeEl[]) {
		this.children = [...nodes];
	}
	querySelector(selector: string): FakeEl | null {
		if (selector.startsWith('#')) {
			const target = selector.slice(1);
			if (this.id === target) return this;
		} else if (selector.startsWith('.')) {
			const cls = selector.slice(1);
			if (this.className.split(/\s+/).includes(cls)) return this;
		} else if (this.tagName.toLowerCase() === selector.toLowerCase()) {
			return this;
		}
		for (const child of this.children) {
			const hit = child.querySelector(selector);
			if (hit) return hit;
		}
		return null;
	}
	contains(node: unknown): boolean {
		if (node === this) return true;
		return this.children.some((c) => c.contains(node));
	}
	focus() {
		this.focused = true;
		(globalThis.document as unknown as { activeElement: unknown }).activeElement = this;
	}
	click() {
		this.clicked++;
	}
}

function buildDialog() {
	const root = new FakeEl('div', 'own-music');
	root.hidden = true;
	const pick = new FakeEl('button', 'own-music-pick');
	const pickSpan = new FakeEl('span');
	const pickLamp = new FakeEl('b');
	pick.append(pickSpan, pickLamp);
	const about = new FakeEl('p', 'own-music-about');
	const status = new FakeEl('p', 'own-music-status');
	const panel = new FakeEl('div', 'own-music-panel');
	const list = new FakeEl('ul', 'own-music-list');
	const actions = new FakeEl('div', 'own-music-actions');
	const folderBtn = new FakeEl('button', 'own-music-folder');
	const allow = new FakeEl('button', 'own-music-allow');
	const reset = new FakeEl('button', 'own-music-reset');
	actions.append(folderBtn, allow, reset);
	panel.append(list, actions);
	const dirInput = new FakeEl('input', 'own-music-dir-input');
	const filesInput = new FakeEl('input', 'own-music-files-input');
	root.append(pick, about, status, panel, dirInput, filesInput);
	const dialog = new FakeEl('dialog', 'settings');
	dialog.append(root);
	return {
		dialog,
		root,
		pick,
		pickSpan,
		pickLamp,
		about,
		status,
		panel,
		list,
		folderBtn,
		allow,
		reset,
		dirInput,
		filesInput
	};
}

function noopStorage(): CustomMusicStorage {
	return {
		load: async () => ({ record: null, evicted: false }),
		save: async () => 'ok',
		clear: async () => {}
	};
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('mountCustomMusic Settings UI (#3581, #3744)', () => {
	it('opens one slot per active moment when Play your own music is clicked, with exact placeholders and accessible moment names', () => {
		const doc = {
			activeElement: null as unknown,
			createElement: (tag: string) => new FakeEl(tag)
		};
		vi.stubGlobal('document', doc);
		try {
			const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
			expect(html).toContain('id="own-music-pick"');
			expect(html).toContain('id="own-music-panel"');
			expect(html).toContain('id="own-music-folder"');

			const dom = buildDialog();
			const controller = createCustomMusic({ storage: noopStorage(), showDirectoryPicker: null });
			mountCustomMusic(dom.dialog as unknown as HTMLElement, { shown: true, controller });

			// Starts folded in Settings; clicking Play your own music opens the slots panel (even via gamepad).
			expect(dom.root.hidden).toBe(false);
			expect(dom.panel.hidden).toBe(true);
			expect(dom.pick.getAttribute('aria-expanded')).toBe('false');

			dom.pick.dispatchEvent(new Event('click'));
			expect(dom.panel.hidden).toBe(false);
			expect(dom.pick.getAttribute('aria-expanded')).toBe('true');
			expect(dom.list.children).toHaveLength(ACTIVE_MUSIC_MOMENTS.length);

			// Check accessible name = moment (NOT placeholder) and exact placeholder text on every row.
			for (let i = 0; i < ACTIVE_MUSIC_MOMENTS.length; i++) {
				const moment = ACTIVE_MUSIC_MOMENTS[i]!;
				const row = dom.list.children[i]!;
				const slotPick = row.querySelector('.own-music-slot-pick')!;
				const labelId = slotPick.getAttribute('aria-labelledby')!;
				const descId = slotPick.getAttribute('aria-describedby')!;
				const labelEl = row.querySelector(`#${labelId}`)!;
				const descEl = row.querySelector(`#${descId}`)!;
				const subEl = row.querySelector('.own-music-slot-sub')!;
				const resetBtn = row.querySelector('.own-music-slot-reset')!;

				expect(labelEl.textContent, moment.id).toBe(moment.label);
				expect(subEl.getAttribute('aria-hidden'), moment.id).toBe('true');
				expect(subEl.textContent, moment.id).toBe(moment.placeholder);
				expect(subEl.hidden, moment.id).toBe(moment.placeholder === '');
				// Spoken description never reads the placeholder.
				if (moment.placeholder) {
					expect(descEl.textContent, moment.id).not.toContain(moment.placeholder);
				}
				expect(resetBtn.disabled, moment.id).toBe(true);
				expect(resetBtn.getAttribute('aria-label')).toBe(`Reset ${moment.label} to game music`);
			}
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('lets a player pick any file for Danger, shows it, and resets that slot back to game music with focus kept', async () => {
		const doc = {
			activeElement: null as unknown,
			createElement: (tag: string) => new FakeEl(tag)
		};
		vi.stubGlobal('document', doc);
		try {
			const dom = buildDialog();
			const controller = createCustomMusic({
				storage: noopStorage(),
				showDirectoryPicker: null,
				createObjectURL: () => 'blob:danger-1',
				revokeObjectURL: () => {}
			});
			mountCustomMusic(dom.dialog as unknown as HTMLElement, {
				shown: true,
				controller,
				isTrustedClick: () => true
			});

			dom.pick.dispatchEvent(new Event('click'));
			const dangerRow = dom.list.children.find(
				(li) => li.getAttribute('data-moment') === 'earthDanger'
			)!;
			const dangerPick = dangerRow.querySelector('.own-music-slot-pick')!;
			const dangerReset = dangerRow.querySelector('.own-music-slot-reset')!;
			const dangerInput = dangerRow.querySelector('.own-music-slot-input')!;
			const dangerSub = dangerRow.querySelector('.own-music-slot-sub')!;

			expect(dangerSub.textContent).toBe('Enemy Attack');
			dangerPick.dispatchEvent(new Event('click'));
			expect(dangerInput.clicked).toBe(1);

			dangerInput.files = [
				new File([new Uint8Array(16)], 'whatever_song_i_like.mp3', { type: 'audio/mpeg' })
			];
			dangerInput.dispatchEvent(new Event('change'));
			await settle();

			expect(controller.urlFor('earthDanger')).toBe('blob:danger-1');
			expect(dom.pickLamp.textContent).toBe('1 of 11');
			expect(dangerSub.textContent).toBe('whatever_song_i_like.mp3');
			expect(dangerReset.disabled).toBe(false);

			// Resetting Danger returns it to the game's track + placeholder and moves focus back to Danger's pick button.
			dangerReset.focus();
			dangerReset.dispatchEvent(new Event('click'));
			await settle();

			expect(controller.urlFor('earthDanger')).toBeNull();
			expect(dangerSub.textContent).toBe('Enemy Attack');
			expect(dangerReset.disabled).toBe(true);
			expect(doc.activeElement).toBe(dangerPick);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('explains to click or tap when a slot or folder button is activated by a gamepad press', () => {
		const doc = {
			activeElement: null as unknown,
			createElement: (tag: string) => new FakeEl(tag)
		};
		vi.stubGlobal('document', doc);
		try {
			const dom = buildDialog();
			const controller = createCustomMusic({ storage: noopStorage(), showDirectoryPicker: null });
			mountCustomMusic(dom.dialog as unknown as HTMLElement, {
				shown: true,
				controller,
				isTrustedClick: () => false
			});

			// Opening the slots panel itself works on gamepad!
			dom.pick.dispatchEvent(new Event('click'));
			expect(dom.panel.hidden).toBe(false);

			// Pressing a slot button on gamepad keeps focus on the button and explains to click or tap.
			const firstSlot = dom.list.children[0]!;
			const slotPick = firstSlot.querySelector('.own-music-slot-pick')!;
			const slotInput = firstSlot.querySelector('.own-music-slot-input')!;
			slotPick.focus();
			slotPick.dispatchEvent(new Event('click'));

			expect(slotInput.clicked).toBe(0);
			expect(dom.status.hidden).toBe(false);
			expect(dom.status.textContent).toContain('Click or tap');
			expect(doc.activeElement).toBe(slotPick);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('auto-opens and flags lost rows when the browser cleared saved music, and lets the player dismiss it', async () => {
		vi.stubGlobal('document', {
			activeElement: null as unknown,
			createElement: (tag: string) => new FakeEl(tag)
		});
		try {
			const flags = new Map([[CUSTOM_MUSIC_FLAG_KEY, 'earthDanger']]);
			const storage = createBrowserCustomMusicStorage(null, {
				getItem: (k) => flags.get(k) ?? null,
				setItem: (k, v) => void flags.set(k, v),
				removeItem: (k) => void flags.delete(k)
			});
			const dom = buildDialog();
			const controller = createCustomMusic({ storage, showDirectoryPicker: null });
			mountCustomMusic(dom.dialog as unknown as HTMLElement, { shown: true, controller });
			await controller.restore();

			expect(dom.status.textContent).toContain('cleared your saved music');
			expect(dom.panel.hidden).toBe(false);
			const dangerRow = dom.list.children.find(
				(li) => li.getAttribute('data-moment') === 'earthDanger'
			)!;
			expect(dangerRow.querySelector('.own-music-slot-sub')!.textContent).toContain('pick again');
			expect(dom.reset.hidden).toBe(false);

			dom.reset.dispatchEvent(new Event('click'));
			await settle();
			expect(dom.panel.hidden).toBe(true);
			expect((await storage.load()).evicted).toBe(false);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('keeps Pick folder inside the panel for quick name-based fills and restores focus on Use game music', async () => {
		const doc = {
			activeElement: null as unknown,
			createElement: (tag: string) => new FakeEl(tag)
		};
		vi.stubGlobal('document', doc);
		try {
			const dom = buildDialog();
			const controller = createCustomMusic({
				storage: noopStorage(),
				showDirectoryPicker: null,
				createObjectURL: () => 'blob:test-1',
				revokeObjectURL: () => {}
			});
			mountCustomMusic(dom.dialog as unknown as HTMLElement, {
				shown: true,
				controller,
				isTrustedClick: () => true
			});

			dom.pick.dispatchEvent(new Event('click'));
			expect(dom.folderBtn.textContent).toBe('Pick folder');

			dom.folderBtn.dispatchEvent(new Event('click'));
			expect(dom.dirInput.clicked).toBe(1);
			dom.dirInput.files = [
				new File([new Uint8Array(16)], 's_earth_music_danger.mp3', { type: 'audio/mpeg' })
			];
			dom.dirInput.dispatchEvent(new Event('change'));
			await settle();

			expect(dom.pickLamp.textContent).toBe('1 of 11');
			expect(dom.folderBtn.textContent).toBe('Change folder');
			expect(dom.reset.hidden).toBe(false);

			dom.reset.focus();
			dom.reset.dispatchEvent(new Event('click'));
			await settle();

			expect(dom.panel.hidden).toBe(true);
			expect(doc.activeElement).toBe(dom.pick);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
