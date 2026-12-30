import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { createCustomMusic } from '../customMusic';
import { mountCustomMusic } from './customMusic';
import {
	CUSTOM_MUSIC_FLAG_KEY,
	createBrowserCustomMusicStorage,
	type CustomMusicStorage
} from '../customMusicStore';

/** Minimal DOM-like element tree to test Settings UI without a browser. */
class FakeEl extends EventTarget {
	hidden = false;
	textContent = '';
	className = '';
	value = '';
	files: File[] | null = null;
	focused = false;
	clicked = 0;
	children: FakeEl[] = [];
	webkitdirectory = true;

	constructor(
		readonly tagName: string,
		readonly id = ''
	) {
		super();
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
	const allow = new FakeEl('button', 'own-music-allow');
	const pickFiles = new FakeEl('button', 'own-music-files');
	const reset = new FakeEl('button', 'own-music-reset');
	actions.append(allow, reset);
	panel.append(list, actions);
	const dirInput = new FakeEl('input', 'own-music-dir-input');
	const filesInput = new FakeEl('input', 'own-music-files-input');
	root.append(pick, about, status, pickFiles, panel, dirInput, filesInput);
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
		allow,
		pickFiles,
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

describe('mountCustomMusic Settings UI (#3581)', () => {
	it('stays hidden on locked devices while working names are in use', () => {
		const dom = buildDialog();
		const controller = createCustomMusic({ storage: noopStorage(), showDirectoryPicker: null });
		mountCustomMusic(dom.dialog as unknown as HTMLElement, { shown: false, controller });
		expect(dom.root.hidden).toBe(true);
	});

	it('explains to click or tap when activated by a gamepad press', () => {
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
			dom.pick.dispatchEvent(new Event('click'));
			expect(dom.dirInput.clicked).toBe(0);
			expect(dom.status.hidden).toBe(false);
			expect(dom.status.textContent).toContain('Click or tap');
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('offers Pick files before anything is picked, for a phone that cannot pick a folder (#3600)', async () => {
		vi.stubGlobal('document', {
			activeElement: null as unknown,
			createElement: (tag: string) => new FakeEl(tag)
		});
		try {
			// The page itself keeps the button out of the panel that starts hidden.
			const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
			const files = html.indexOf('id="own-music-files"');
			expect(files).toBeGreaterThan(html.indexOf('id="own-music"'));
			expect(files).toBeLessThan(html.indexOf('id="own-music-panel"'));

			const dom = buildDialog();
			const controller = createCustomMusic({ storage: noopStorage(), showDirectoryPicker: null });
			mountCustomMusic(dom.dialog as unknown as HTMLElement, {
				shown: true,
				controller,
				isTrustedClick: () => true
			});
			// The folder picker comes back with nothing.
			dom.pick.dispatchEvent(new Event('click'));
			dom.dirInput.files = [];
			dom.dirInput.dispatchEvent(new Event('change'));
			await settle();
			expect(dom.panel.hidden).toBe(true);
			expect(dom.pickFiles.hidden).toBe(false);
			dom.pickFiles.dispatchEvent(new Event('click'));
			expect(dom.filesInput.clicked).toBe(1);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('lets the player dismiss the cleared-storage warning for good', async () => {
		vi.stubGlobal('document', {
			activeElement: null as unknown,
			createElement: (tag: string) => new FakeEl(tag)
		});
		try {
			const flags = new Map([[CUSTOM_MUSIC_FLAG_KEY, '1']]);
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
			expect(dom.reset.hidden).toBe(false);

			dom.reset.dispatchEvent(new Event('click'));
			await settle();
			expect(dom.panel.hidden).toBe(true);
			expect((await storage.load()).evicted).toBe(false);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('updates the menu after picking files and restores focus on one-press reset', async () => {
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

			// Before picking: clean single button, panel hidden, helper names shown.
			expect(dom.root.hidden).toBe(false);
			expect(dom.pickSpan.textContent).toBe('Play your own music');
			expect(dom.panel.hidden).toBe(true);
			expect(dom.about.textContent).toContain('game_music_start_loop');

			// Pick via folder input.
			dom.pick.dispatchEvent(new Event('click'));
			expect(dom.dirInput.clicked).toBe(1);
			dom.dirInput.files = [
				new File([new Uint8Array(16)], 'game_music_start_loop.mp3', { type: 'audio/mpeg' })
			];
			dom.dirInput.dispatchEvent(new Event('change'));
			await settle();

			expect(dom.panel.hidden).toBe(false);
			expect(dom.pickSpan.textContent).toBe('Change music folder');
			expect(dom.pickLamp.textContent).toBe('1 of 11');
			expect(dom.reset.hidden).toBe(false);
			expect(dom.list.children).toHaveLength(11);
			const listedNames = dom.list.children.map((li) => li.querySelector('small')?.textContent);
			for (const expected of [
				'game_music_start_loop',
				'idol_song',
				'city_music_intruders',
				'biome_wave_complete',
				'earth_music_calm_loop',
				'earth_music_stealth_loop',
				'earth_music_new_wave',
				'earth_music_battle_loop',
				'earth_music_danger_loop',
				'earth_music_triumph',
				'earth_music_invid_hallucination'
			]) {
				expect(listedNames).toContain(`File name: ${expected}`);
			}

			// Reset moves focus back to pick button when panel hides.
			dom.reset.focus();
			dom.reset.dispatchEvent(new Event('click'));
			await settle();

			expect(dom.panel.hidden).toBe(true);
			expect(dom.pickSpan.textContent).toBe('Play your own music');
			expect(doc.activeElement).toBe(dom.pick);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
