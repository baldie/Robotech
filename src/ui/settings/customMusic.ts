/**
 * Settings UI for player-supplied local music (#3581, #3744):
 * pressing "Play your own music" opens one slot per active moment so a player
 * picks a song for any moment without typing a file name, sees David's exact
 * empty-slot placeholder (never read as the slot's accessible name), can return
 * any slot to the game's own track, and can still pick a folder to quick-fill
 * slots by name (with hand-picked slots always winning).
 */
import {
	ACTIVE_MUSIC_MOMENTS,
	customMusicAbout,
	customMusicBadge,
	customMusicNoticeText,
	customMusicRows,
	type MusicMomentId
} from '../../core/audio/customMusic';
import type { CustomMusicController } from '../customMusic';

export interface CustomMusicMenuOptions {
	/** Whether to show this control (public for everyone in Settings, #3744). */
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

interface SlotRowRefs {
	readonly id: MusicMomentId;
	readonly item: HTMLLIElement;
	readonly pick: HTMLButtonElement;
	readonly state: HTMLSpanElement;
	readonly sub: HTMLSpanElement;
	readonly desc: HTMLSpanElement;
	readonly reset: HTMLButtonElement;
	readonly input: HTMLInputElement;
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
	const folderBtn = root.querySelector<HTMLButtonElement>('#own-music-folder')!;
	const allow = root.querySelector<HTMLButtonElement>('#own-music-allow')!;
	const reset = root.querySelector<HTMLButtonElement>('#own-music-reset')!;
	const dirInput = root.querySelector<HTMLInputElement>('#own-music-dir-input')!;
	const filesInput = root.querySelector<HTMLInputElement>('#own-music-files-input')!;

	const canPickFolder = controller.hasDirectoryPicker || supportsDirectoryInput(dirInput);
	let open = false;
	let autoOpenedFor: 'none' | 'permission' | 'evicted' = 'none';

	function openFolderFallback() {
		if (supportsDirectoryInput(dirInput)) {
			dirInput.value = '';
			dirInput.click();
		} else {
			filesInput.value = '';
			filesInput.click();
		}
	}

	// Build each slot row once so updates never tear down focused controls.
	const slotRefs: SlotRowRefs[] = ACTIVE_MUSIC_MOMENTS.map((moment) => {
		const item = document.createElement('li');
		item.className = 'own-music-slot';
		item.setAttribute('data-moment', moment.id);

		const labelId = `own-music-label-${moment.id}`;
		const descId = `own-music-desc-${moment.id}`;

		const pickBtn = document.createElement('button');
		pickBtn.type = 'button';
		pickBtn.className = 'own-music-slot-pick';
		// Accessible name is the moment itself ("Danger"), never the placeholder (#3744).
		pickBtn.setAttribute('aria-labelledby', labelId);
		pickBtn.setAttribute('aria-describedby', descId);

		const top = document.createElement('span');
		top.className = 'own-music-slot-top';

		const label = document.createElement('span');
		label.className = 'own-music-moment';
		label.id = labelId;
		label.textContent = moment.label;

		const state = document.createElement('span');
		state.className = 'own-music-state';
		state.setAttribute('aria-hidden', 'true');

		top.append(label, state);

		const sub = document.createElement('span');
		sub.className = 'own-music-slot-sub';
		sub.setAttribute('aria-hidden', 'true');

		pickBtn.append(top, sub);

		const resetBtn = document.createElement('button');
		resetBtn.type = 'button';
		resetBtn.className = 'own-music-slot-reset';
		resetBtn.textContent = 'Reset';
		resetBtn.setAttribute('aria-label', `Reset ${moment.label} to game music`);
		resetBtn.disabled = true;

		const desc = document.createElement('span');
		desc.className = 'visually-hidden';
		desc.id = descId;

		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'audio/*';
		input.className = 'own-music-slot-input';
		input.setAttribute('data-moment', moment.id);
		input.hidden = true;
		input.tabIndex = -1;
		input.setAttribute('aria-hidden', 'true');

		pickBtn.addEventListener('click', (event) => {
			if (!isTrustedClick(event)) {
				controller.setNotice('padBlocked');
				return;
			}
			input.value = '';
			input.click();
		});

		input.addEventListener('change', () => {
			const file = input.files?.[0];
			input.value = '';
			if (file) void controller.pickSlotFile(moment.id, file);
		});

		resetBtn.addEventListener('click', () => {
			const hadFocus = document.activeElement === resetBtn;
			void controller.clearSlot(moment.id).then(() => {
				if (hadFocus) pickBtn.focus();
			});
		});

		item.append(pickBtn, resetBtn, desc, input);
		return { id: moment.id, item, pick: pickBtn, state, sub, desc, reset: resetBtn, input };
	});
	list.replaceChildren(...slotRefs.map((ref) => ref.item));

	pick.addEventListener('click', () => {
		open = !open;
		render();
		if (open) pick.scrollIntoView?.({ block: 'start' });
	});

	folderBtn.addEventListener('click', (event) => {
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

	allow.addEventListener('click', (event) => {
		if (!isTrustedClick(event)) {
			controller.setNotice('padBlocked');
			return;
		}
		void controller.allowAccess();
	});

	reset.addEventListener('click', () => {
		const hadFocus = panel.contains(document.activeElement);
		open = false;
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

		if (snap.needsPermission && autoOpenedFor !== 'permission') {
			open = true;
			autoOpenedFor = 'permission';
		} else if (snap.notice === 'storageCleared' && autoOpenedFor !== 'evicted') {
			open = true;
			autoOpenedFor = 'evicted';
		} else if (!snap.needsPermission && snap.notice !== 'storageCleared') {
			autoOpenedFor = 'none';
		}

		pickLabel.textContent = 'Play your own music';
		pick.setAttribute('aria-expanded', String(open));
		const badge = customMusicBadge(snap);
		pickLamp.textContent = badge;
		pickLamp.hidden = badge === '';
		about.textContent = customMusicAbout(snap);

		const noticeText = customMusicNoticeText(snap.notice);
		status.textContent = noticeText;
		status.hidden = noticeText === '';

		const hadPanelFocus = panel.contains(document.activeElement);
		panel.hidden = !open;
		allow.hidden = !snap.needsPermission;
		folderBtn.textContent = snap.hasFolder
			? canPickFolder
				? 'Change folder'
				: 'Pick files by name'
			: canPickFolder
				? 'Pick folder'
				: 'Pick files by name';

		const hasAnythingToClear =
			snap.active ||
			snap.needsPermission ||
			Object.keys(snap.slots).length > 0 ||
			snap.notice === 'storageCleared' ||
			snap.notice === 'permissionDenied' ||
			snap.notice === 'folderMissing';
		reset.hidden = !hasAnythingToClear;

		if (panel.hidden && hadPanelFocus) pick.focus();

		const rows = customMusicRows(snap);
		for (let i = 0; i < slotRefs.length; i++) {
			const ref = slotRefs[i]!;
			const row = rows[i]!;
			const slot = snap.slots[row.id];

			ref.item.className = row.isCustom
				? 'own-music-slot own-music-custom'
				: row.needsAttention
					? 'own-music-slot own-music-attention'
					: 'own-music-slot';

			ref.desc.textContent = row.status;

			if (row.isCustom) {
				ref.state.textContent =
					slot?.kind === 'custom' && slot.source === 'folder' ? 'From folder' : 'Your file';
				ref.sub.textContent = row.trackName;
				ref.sub.className = 'own-music-slot-sub own-music-track';
				ref.sub.hidden = false;
			} else if (row.needsAttention) {
				ref.state.textContent =
					slot?.kind === 'lost'
						? 'Lost'
						: slot?.kind === 'missing'
							? 'Missing'
							: slot?.kind === 'unplayable'
								? "Couldn't play"
								: 'Needs access';
				ref.sub.textContent =
					slot?.kind === 'lost'
						? 'Saved song lost — pick again'
						: slot?.kind === 'missing'
							? 'File missing — pick again'
							: slot?.kind === 'unplayable'
								? "Couldn't play — pick again"
								: 'Press Allow folder access below';
				ref.sub.className = 'own-music-slot-sub own-music-warn';
				ref.sub.hidden = false;
			} else {
				ref.state.textContent = row.status;
				ref.sub.textContent = row.placeholder;
				ref.sub.className = 'own-music-slot-sub own-music-placeholder';
				ref.sub.hidden = row.placeholder === '';
			}

			const hadResetFocus = document.activeElement === ref.reset;
			ref.reset.disabled = !row.canReset;
			if (ref.reset.disabled && hadResetFocus) ref.pick.focus();
		}
	}

	controller.subscribe(render);
	render();
	return { render };
}
