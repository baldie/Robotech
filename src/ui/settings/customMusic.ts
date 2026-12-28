/**
 * Settings UI for player-supplied local music (#3581):
 * one press next to Mute music to pick a folder (or files), a per-moment list
 * showing what plays and the file name it looks for, one-press permission
 * reconnect after reload, and one press back to the game's own music.
 */
import {
	customMusicAbout,
	customMusicBadge,
	customMusicNoticeText,
	customMusicRows
} from '../../core/audio/customMusic';
import type { CustomMusicController } from '../customMusic';

export interface CustomMusicMenuOptions {
	/** Whether to show this control (true on unlocked devices until David's final names land). */
	readonly shown: boolean;
	readonly controller: CustomMusicController;
	/**
	 * Whether a click event carries browser user activation (mouse, touch, or
	 * keyboard Enter/Space). Gamepad `activate()` dispatches a synthetic click
	 * (`isTrusted === false`), which browsers refuse for file pickers.
	 */
	readonly isTrustedClick?: (event: Event) => boolean;
}

function supportsDirectoryInput(input: HTMLInputElement): boolean {
	return 'webkitdirectory' in input;
}

export function mountCustomMusic(dialog: HTMLElement, options: CustomMusicMenuOptions) {
	const root = dialog.querySelector<HTMLElement>('#own-music');
	if (!root) return { render() {} };
	const { controller } = options;
	const isTrustedClick = options.isTrustedClick ?? ((event: Event) => event.isTrusted !== false);

	root.hidden = !options.shown;
	if (!options.shown) return { render() {} };

	const pick = root.querySelector<HTMLButtonElement>('#own-music-pick')!;
	const pickLabel = pick.querySelector<HTMLElement>('span')!;
	const pickLamp = pick.querySelector<HTMLElement>('b')!;
	const about = root.querySelector<HTMLElement>('#own-music-about')!;
	const status = root.querySelector<HTMLElement>('#own-music-status')!;
	const panel = root.querySelector<HTMLElement>('#own-music-panel')!;
	const list = root.querySelector<HTMLUListElement>('#own-music-list')!;
	const allow = root.querySelector<HTMLButtonElement>('#own-music-allow')!;
	const pickFiles = root.querySelector<HTMLButtonElement>('#own-music-files')!;
	const reset = root.querySelector<HTMLButtonElement>('#own-music-reset')!;
	const dirInput = root.querySelector<HTMLInputElement>('#own-music-dir-input')!;
	const filesInput = root.querySelector<HTMLInputElement>('#own-music-files-input')!;

	const canPickFolder = controller.hasDirectoryPicker || supportsDirectoryInput(dirInput);

	function openFolderFallback() {
		if (supportsDirectoryInput(dirInput)) {
			dirInput.value = '';
			dirInput.click();
		} else {
			filesInput.value = '';
			filesInput.click();
		}
	}

	pick.addEventListener('click', (event) => {
		if (!isTrustedClick(event)) {
			controller.setNotice('padBlocked');
			return;
		}
		if (controller.hasDirectoryPicker) {
			void controller.pickDirectory().then((result) => {
				if (result === 'fallback') openFolderFallback();
			});
			return;
		}
		openFolderFallback();
	});

	pickFiles.addEventListener('click', (event) => {
		if (!isTrustedClick(event)) {
			controller.setNotice('padBlocked');
			return;
		}
		filesInput.value = '';
		filesInput.click();
	});

	allow.addEventListener('click', (event) => {
		if (!isTrustedClick(event)) {
			controller.setNotice('padBlocked');
			return;
		}
		void controller.allowAccess();
	});

	reset.addEventListener('click', () => {
		const hadFocus = panel.contains(document.activeElement);
		void controller.clear().then(() => {
			if (hadFocus) pick.focus();
		});
	});

	dirInput.addEventListener('change', () => {
		const picked = Array.from(dirInput.files ?? []);
		dirInput.value = '';
		if (picked.length > 0) void controller.applyFiles(picked);
	});

	filesInput.addEventListener('change', () => {
		const picked = Array.from(filesInput.files ?? []);
		filesInput.value = '';
		if (picked.length > 0) void controller.applyFiles(picked);
	});

	function render() {
		const snap = controller.snapshot();
		pickLabel.textContent = snap.active
			? canPickFolder
				? 'Change music folder'
				: 'Change music files'
			: 'Play your own music';
		const badge = customMusicBadge(snap);
		pickLamp.textContent = badge;
		pickLamp.hidden = badge === '';
		about.textContent = customMusicAbout(snap);

		const noticeText = customMusicNoticeText(snap.notice);
		status.textContent = noticeText;
		status.hidden = noticeText === '';

		const hadPanelFocus = panel.contains(document.activeElement);
		panel.hidden = !snap.showPanel;
		allow.hidden = !snap.needsPermission;
		// When folder picking is primary, still offer one-tap file picking as fallback (phones/browsers).
		pickFiles.hidden = !canPickFolder;
		reset.hidden = !snap.active && !snap.needsPermission;
		if (panel.hidden && hadPanelFocus) pick.focus();

		const rows = customMusicRows(snap);
		list.replaceChildren(
			...rows.map((row) => {
				const item = document.createElement('li');
				if (row.isCustom) item.className = 'own-music-custom';
				const head = document.createElement('div');
				head.className = 'own-music-row';
				const label = document.createElement('span');
				label.className = 'own-music-moment';
				label.textContent = row.label;
				const state = document.createElement('span');
				state.className = 'own-music-state';
				state.textContent = row.status;
				head.append(label, state);
				const name = document.createElement('small');
				name.className = 'own-music-file';
				name.textContent = `File name: ${row.fileName}`;
				item.append(head, name);
				return item;
			})
		);
	}

	controller.subscribe(render);
	render();
	return { render };
}
