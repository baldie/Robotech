/**
 * The in-game credits roll (#3411): shown when the player finishes Earth after
 * wave 3. Reads `/credits.txt` (the exact file emitted from `CREDITS.md`) so
 * every new credit appears in both and nothing is typed twice, keeping the
 * fan-project notice (#2161). Stays silent until David's track (#3471) lands.
 *
 * Stepped on the frame clock (`step(dtMs)`) so shots on the fake clock are
 * deterministic. Any press or tap skips it on keyboard, pad and phone.
 *
 * Taste call (taste:pacing): the roll's speed and starting position are guesses,
 * not yet seen by David.
 */
import { FALLBACK_NOTICE, parseCredits, type ParsedCredits } from '../../core/credits';
import type { InputDevice } from '../../core/input/intent';

export const CREDITS_ROLL = {
	/** Upward scroll speed, px/s. */
	speedPx: 54,
	/** Initial vertical offset as a share of the stage height so the title and notice read at once. */
	startShare: 0.22,
	/** Fallback stage height (px) when layout is not measured (e.g. unit tests). */
	fallbackStagePx: 600,
	/** Fallback track height (px) when layout is not measured. */
	fallbackTrackPx: 1200,
	/** Extra clearance past the end of the track before auto-advancing (px). */
	tailPx: 48
} as const;

export function creditsSkipPrompt(device: InputDevice): string {
	if (device === 'touch') return 'Tap anywhere to skip';
	if (device === 'gamepad') return 'Press any button to skip';
	return 'Press any key or click to skip';
}

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

export interface CreditsRollOptions {
	/** Reads the credits markdown (normally `fetch('/credits.txt')`). */
	fetchCredits(): Promise<string | null>;
	/** Called once when the roll finishes scrolling or is skipped. */
	onDone(): void;
}

export function createCreditsRoll(parent: HTMLElement, options: CreditsRollOptions) {
	const screen = document.createElement('div');
	screen.id = 'credits-roll';
	screen.setAttribute('role', 'dialog');
	screen.setAttribute('aria-modal', 'true');
	screen.setAttribute('aria-label', 'Credits');
	screen.hidden = true;

	const stage = document.createElement('div');
	stage.className = 'credits-stage';
	const track = document.createElement('div');
	track.className = 'credits-track';
	stage.append(track);

	const hint = document.createElement('p');
	hint.className = 'credits-skip';
	hint.setAttribute('role', 'status');

	screen.append(stage, hint);
	parent.append(screen);

	let open = false;
	let y = 0;
	let loadId = 0;
	let parsed: ParsedCredits | null = null;
	let padSeeded = false;
	const padHeld = new Set<string>();

	function renderCredits(data: ParsedCredits) {
		const header = document.createElement('header');
		header.className = 'credits-head';
		const eyebrow = document.createElement('p');
		eyebrow.className = 'credits-eyebrow';
		eyebrow.textContent = 'Earth Reclaimed';
		const title = document.createElement('h2');
		title.className = 'credits-title';
		title.textContent = 'Robocross: City Adrift';
		const notice = document.createElement('p');
		notice.className = 'credits-notice';
		notice.textContent = data.notice;
		header.append(eyebrow, title, notice);

		const sections = data.sections.map((sec) => {
			const box = document.createElement('section');
			box.className = 'credits-section';
			const h3 = document.createElement('h3');
			h3.textContent = sec.title;
			const list = document.createElement('dl');
			list.className = 'credits-list';
			for (const entry of sec.entries) {
				const row = document.createElement('div');
				row.className = 'credits-row';
				const dt = document.createElement('dt');
				dt.textContent = entry.role;
				const dd = document.createElement('dd');
				dd.textContent = entry.credit;
				row.append(dt, dd);
				list.append(row);
			}
			box.append(h3, list);
			return box;
		});

		const foot = document.createElement('p');
		foot.className = 'credits-end';
		foot.textContent = 'Thank you for playing';

		track.replaceChildren(header, ...sections, foot);
	}

	function applyPosition() {
		track.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
	}

	function finish() {
		if (!open) return;
		open = false;
		loadId++;
		screen.hidden = true;
		document.body.classList.remove('credits-roll');
		delete document.body.dataset['credits'];
		options.onDone();
	}

	function close() {
		if (!open) return;
		open = false;
		loadId++;
		screen.hidden = true;
		document.body.classList.remove('credits-roll');
		delete document.body.dataset['credits'];
	}

	// Any tap or click on the credits skips them, on its `click`, the last a tap sends:
	// gone at the `pointerdown`, they would leave that click to the button under them
	// (#3729). The Finish click that opened them has been to its own button already.
	screen.addEventListener('pointerdown', (event) => event.stopPropagation());
	screen.addEventListener('click', (event) => {
		event.stopPropagation();
		finish();
	});

	// eslint-disable-next-line robotech/input-through-presses -- credits skip is UI outside the sim
	window.addEventListener(
		'keydown',
		(event) => {
			if (!open || event.repeat || MODIFIER_KEYS.has(event.key)) return;
			event.preventDefault();
			event.stopPropagation();
			finish();
		},
		true
	);

	return {
		show(device: InputDevice) {
			open = true;
			padSeeded = false;
			padHeld.clear();
			const mine = ++loadId;
			hint.textContent = creditsSkipPrompt(device);
			renderCredits(parsed ?? { notice: FALLBACK_NOTICE, sections: [] });
			screen.hidden = false;
			document.body.classList.add('credits-roll');
			document.body.dataset['credits'] = 'open';
			const stageH = stage.clientHeight || CREDITS_ROLL.fallbackStagePx;
			y = Math.round(stageH * CREDITS_ROLL.startShare);
			applyPosition();
			if (!parsed) {
				void options.fetchCredits().then((raw) => {
					if (mine !== loadId || !open || !raw) return;
					parsed = parseCredits(raw);
					renderCredits(parsed);
				});
			}
		},
		/** Advances the scroll on the frame clock; auto-advances once the track clears the top. */
		step(dtMs: number, device: InputDevice) {
			if (!open) return;
			const nextHint = creditsSkipPrompt(device);
			if (hint.textContent !== nextHint) hint.textContent = nextHint;
			if (!(dtMs > 0)) return;
			y -= (CREDITS_ROLL.speedPx * dtMs) / 1000;
			applyPosition();
			const trackH = track.scrollHeight || CREDITS_ROLL.fallbackTrackPx;
			if (y < -(trackH + CREDITS_ROLL.tailPx)) finish();
		},
		/** Any fresh button press on a connected gamepad skips the roll. */
		pollPads(pads: readonly (Gamepad | null)[]) {
			const now = new Set<string>();
			for (let pi = 0; pi < pads.length; pi++) {
				const p = pads[pi];
				if (!p || p.connected === false) continue;
				for (let bi = 0; bi < p.buttons.length; bi++) {
					if (p.buttons[bi]?.pressed) now.add(`${pi}:${bi}`);
				}
			}
			const fresh = [...now].some((k) => !padHeld.has(k));
			padHeld.clear();
			for (const k of now) padHeld.add(k);
			if (!open) return;
			// First poll after opening seeds any button still held from Victory so it never skips at once.
			if (!padSeeded) {
				padSeeded = true;
				return;
			}
			if (fresh) finish();
		},
		close,
		get open() {
			return open;
		},
		get offsetY() {
			return y;
		}
	};
}
