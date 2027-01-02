import { controlRows } from '../../core/input/bindings';
import {
	effectivePrefs,
	PREF_PARAMS,
	togglePref,
	type ControlPrefs,
	type PrefDefaults,
	type PrefKey,
	type PrefOverrides,
	type SavedPrefs
} from '../../core/input/prefs';
import type { TouchScheme } from '../../core/input/touch';
import { createMenuController, createMenuFocus, type MenuVia } from './controller';
import { stepExperiment, type Experiment, type StoredExperiments } from '../../core/experiments';
import { experimentRows, focusAfterHide } from './experiments';
import { graphicsRows, toggleGraphics, type GraphicsOff } from '../../render/graphics';
import { experimentsShown } from '../../core/devDevice';
import { perfCaptureRow } from '../../core/perf';
import type { TimingsSwitch } from '../../core/timings/switch';
import {
	startBiomeRow,
	startBiomeShown,
	stepStartBiome,
	type StartPlace
} from '../../core/startBiome';
import { NO_SUCH_WAVE, readStartWave, startWaveRow } from '../../core/startWave';
import { startAlphaRow } from '../../core/startAlpha';
import { mountBuild } from './build';
import { mountCustomMusic, type CustomMusicMenuOptions } from './customMusic';
import { mountHiscores, type Fetch, type HiscoresSource } from './hiscores';
import { mountCrashLine } from '../crash/menuLine';
import { padLine } from './padLine';

/**
 * The settings menu (#128), the game's first menu (#99). Esc, a pad's Start or
 * the HUD's Menu button opens it, and the game pauses while it is open. It
 * holds the invert toggles, the tilt switch on touch screens (#182), the one
 * mute button (#105), the Graphics switches (#2445), the Experimental switches (#255), the controls list,
 * the build and its last merges (#936) and the credits.
 *
 * A modal <dialog>: the page behind it is inert and focus stays inside. The
 * behaviour (Esc, the pad, the close request, focus) is `controller.ts`, tested
 * without a browser; this file binds it to the markup in index.html.
 */
export interface SettingsMenuOptions {
	/** What is stored. */
	saved: SavedPrefs;
	/** What the link forces (`?pitch=`, `?wheel=`, `?touch=`): shown, locked, never stored. */
	overrides: PrefOverrides;
	/** The device's defaults, for a setting the player has not chosen. */
	defaults: PrefDefaults;
	/**
	 * The player flipped a setting: fly with `effective`, store `saved`. Called
	 * inside the click, so it may ask iOS for motion; the menu redraws once the
	 * returned promise settles, to show a refusal at once.
	 */
	onPrefs(effective: ControlPrefs, saved: SavedPrefs): Promise<void> | void;
	/** The touch scheme in force, for the touch column. */
	scheme(): TouchScheme;
	/** A finger's slide rolls while tilt steers (#2845): the Roll row names it. */
	slideRolls?: () => boolean;
	/** The pilot has the hand blaster (#2896): the controls list names its press. */
	blaster?: () => boolean;
	/** Whether to offer the tilt switch: a touch screen. */
	touch(): boolean;
	/** Guardian is there now (#218; in the city, #302): the controls list names the transform. */
	guardian?: () => boolean;
	/** On foot is on (#222): the controls list gains its rows. */
	foot?: () => boolean;
	/** Repair is on (#446, standard since #605 A): with on foot, the list gains its row (#754). */
	repair?: () => boolean;
	/** The pilot's hand (#918): its pick up / drop row. */
	hand?: () => boolean;
	/** The fighter's keys (#908): false under `?fighterkeys=old`, when the list names the old ones. */
	fighterKeys?: boolean;
	/** Drivable cars (#810): the list gains rows for getting in and driving. */
	drive?: () => boolean;
	/** A held button accelerates (#3294); false under `?gasbutton=off`. */
	gasButton?: () => boolean;
	/** Tilt is on but motion is refused or missing, so drag steers. */
	tiltUnavailable(): boolean;
	/** Whether the menu may open now (`menuMayOpen`). */
	canOpen(via: MenuVia): boolean;
	onOpen(): void;
	onClose(): void;
	/** Called synchronously right after closing the dialog to resume play (#4585). */
	onResume?(): void;
	/** The Graphics section (#2445), on every device. */
	graphics: GraphicsOptions;
	/** The Experimental section (#255); hidden when the registry is empty or the device locked (#1597). */
	experiments: ExperimentOptions;
	/**
	 * End run (#1590): shown while an endless run goes on; a press closes the
	 * menu and ends the run, its score kept for the high scores (#1589).
	 */
	endRun?: { shown(): boolean; end(): void };
	/** Skip opening (#2913), while Earth's plays: straight to the town. */
	skipOpening?: { shown(): boolean; skip(): void };
	/** The shared high-score boards (#1589, #3750, ui/settings/hiscores): City, Earth, Fastest runs. */
	hiscores?: { source: HiscoresSource; fetch: Fetch } | { url: string | null; fetch: Fetch };
	/** The Dev section (#2024, #2160): Start in biome picker, on David's unlocked devices only. */
	dev?: DevOptions;
	/** Player-supplied local music (#3581): next to Mute music in Settings. */
	customMusic?: CustomMusicMenuOptions;
}

export interface DevOptions {
	/** David's device (#1597): only an unlocked device shows the section. */
	unlocked: boolean;
	/** The link as typed (`location.search`): `biome=`/`at=` locks Start in city; `perf=` locks Frame capture. */
	search: string;
	/** Start in biome as stored when the page loaded: what is running. */
	booted: StartPlace;
	save(biome: StartPlace): void;
	/** Start on Wave # (#4045) as stored when the page loaded: what is running. */
	waveBooted: number;
	saveWave(wave: number): void;
	/** Start with Alpha Fighter (#4509) as stored when the page loaded: what is running. */
	alphaBooted: boolean;
	saveAlpha(on: boolean): void;
	/** Frame capture (#1993, #2122) as stored when the page loaded: what is running. */
	perfBooted: boolean;
	savePerf(on: boolean): void;
	/** Send timings to Mach (#3864): takes hold at once, no reload. */
	timings: Pick<TimingsSwitch, 'row' | 'set'>;
	/** Keep Protoculture full (#4044, core/earth/fullTank): takes hold at once, no reload. */
	fullTank: { on(): boolean; set(on: boolean): void };
	/** Applies either control: both are read at boot. */
	reload(): void;
}

export interface GraphicsOptions {
	/** The link as typed (`location.search`): its words lock their rows. */
	link: string;
	/** The link and the stored experiments: which effects there are to turn off. */
	search: string;
	lowPower: boolean;
	/** What was off when the page loaded: what is running. */
	booted: GraphicsOff;
	save(off: GraphicsOff): void;
	/** Applies them: every effect is built at boot. */
	reload(): void;
}

export interface ExperimentOptions {
	/** David's device (#1597): only an unlocked device shows the section. */
	unlocked: boolean;
	/** "Lock this device": clears the flag; the section is gone from the next boot. */
	lock(): void;
	registry: readonly Experiment[];
	/** The link as typed (`location.search`): its words lock their rows. */
	search: string;
	/** What was stored when the page loaded: what is running. */
	booted: StoredExperiments;
	save(stored: StoredExperiments): void;
	/** Applies them: every experiment is read at boot. */
	reload(): void;
}

const ABOUT = {
	invertPitch: ['W noses down, S noses up', 'W noses up, S noses down'],
	invertWheel: ['Scroll up to zoom in', 'Natural scrolling: swipe up to zoom in'],
	tilt: ['Drag a finger to steer', 'Tilt the device to steer']
} as const;
const KEYS: readonly PrefKey[] = ['invertPitch', 'invertWheel', 'tilt'];

export function createSettingsMenu(options: SettingsMenuOptions) {
	const dialog = document.querySelector<HTMLDialogElement>('#settings')!;
	const opener = document.querySelector<HTMLButtonElement>('#menu')!;
	const resume = dialog.querySelector<HTMLButtonElement>('#resume')!;
	const endRun = dialog.querySelector<HTMLButtonElement>('#end-run');
	const skipOpening = dialog.querySelector<HTMLButtonElement>('#skip-opening');
	const table = dialog.querySelector<HTMLTableElement>('#controls-list')!;
	const padsSaid = dialog.querySelector<HTMLElement>('#pad-line')!;
	const toggles: Record<PrefKey, HTMLButtonElement> = {
		invertPitch: dialog.querySelector<HTMLButtonElement>('#invert-pitch')!,
		invertWheel: dialog.querySelector<HTMLButtonElement>('#invert-wheel')!,
		tilt: dialog.querySelector<HTMLButtonElement>('#tilt-steer')!
	};
	const { overrides, defaults } = options;
	let saved = { ...options.saved };
	mountGraphics(dialog, options.graphics);
	const experiments = mountExperiments(dialog, options.experiments);
	const customMusic = options.customMusic ? mountCustomMusic(dialog, options.customMusic) : null;
	const dev = options.dev && mountDev(dialog, options.dev);
	const build = mountBuild(dialog);
	const hiscores = options.hiscores
		? mountHiscores(
				dialog,
				'source' in options.hiscores ? options.hiscores.source : options.hiscores.url,
				options.hiscores.fetch
			)
		: null;
	// Clearing hides the line, so focus moves to Resume rather than into nothing.
	const crash = mountCrashLine(dialog, () => resume.focus());

	function render() {
		const prefs = effectivePrefs(saved, overrides, defaults);
		for (const key of KEYS) {
			const button = toggles[key];
			const forced = overrides[key] !== undefined;
			button.setAttribute('aria-checked', String(prefs[key]));
			// A link's setting shows as it flies, and cannot be flipped from here.
			button.disabled = forced;
			button.querySelector('b')!.textContent = prefs[key] ? 'On' : 'Off';
			const about = document.getElementById(button.getAttribute('aria-describedby')!);
			if (about) {
				const { name, on, off } = PREF_PARAMS[key];
				const said = `?${name}=${prefs[key] ? on : off}`;
				const blocked = key === 'tilt' && prefs.tilt && options.tiltUnavailable();
				about.textContent =
					(blocked ? 'Motion is off on this device: drag steers' : ABOUT[key][prefs[key] ? 1 : 0]) +
					(forced ? ` · set by the link (${said})` : '');
			}
		}
		// Tilt means nothing without a touch screen.
		const touch = options.touch();
		toggles.tilt.hidden = !touch;
		const tiltAbout = document.getElementById(toggles.tilt.getAttribute('aria-describedby')!);
		if (tiltAbout) tiltAbout.hidden = !touch;
		experiments.render();
		customMusic?.render();
		crash.render();
		if (endRun) endRun.hidden = !options.endRun?.shown();
		if (skipOpening) skipOpening.hidden = !options.skipOpening?.shown();
		renderControls(
			table,
			controlRows(
				options.scheme(),
				prefs.invertPitch,
				options.guardian?.(),
				options.foot?.(),
				options.repair?.(),
				options.hand?.(),
				options.fighterKeys ?? true,
				options.drive?.(),
				options.slideRolls?.(),
				options.blaster?.(),
				options.gasButton?.()
			)
		);
	}

	for (const key of KEYS) {
		toggles[key].addEventListener('click', () => {
			const next = togglePref(saved, overrides, key, defaults);
			if (!next) return;
			saved = next;
			const answered = options.onPrefs(effectivePrefs(saved, overrides, defaults), { ...saved });
			render();
			void Promise.resolve(answered).then(render, render);
		});
	}

	const focusables = () =>
		[
			...dialog.querySelectorAll<HTMLElement>(
				'button:not(:disabled), input:not(:disabled), a[href]'
			)
		].filter((element) => element.getClientRects().length > 0);
	const focus = createMenuFocus(focusables, () => document.activeElement);
	const controller = createMenuController({
		dialog,
		win: window,
		canOpen: options.canOpen,
		focus: { ...focus, first: () => resume.focus() },
		onOpen() {
			build.fold();
			hiscores?.fold();
			render();
			dev?.render();
			opener.setAttribute('aria-expanded', 'true');
			options.onOpen();
		},
		onClose() {
			opener.setAttribute('aria-expanded', 'false');
			options.onClose();
		},
		...(options.onResume ? { onResume: options.onResume } : {})
	});

	opener.addEventListener('click', () => controller.show('button'));
	resume.addEventListener('click', () => controller.hide());
	endRun?.addEventListener('click', () => {
		controller.hide('end');
		options.endRun?.end();
	});
	skipOpening?.addEventListener('click', () => {
		controller.hide();
		options.skipOpening?.skip();
	});
	// A click on the backdrop (outside the panel) resumes, as Esc does.
	dialog.addEventListener('click', (event) => {
		if (event.target !== dialog) return;
		const box = dialog.getBoundingClientRect();
		const inside =
			event.clientX >= box.left &&
			event.clientX <= box.right &&
			event.clientY >= box.top &&
			event.clientY <= box.bottom;
		if (!inside) controller.hide();
	});

	render();
	const pollPads = controller.pollPads;
	return Object.assign(controller, {
		/** The controller's poll, and the pads' line kept up while the menu is open (#3048). */
		pollPads(pads: readonly (Gamepad | null)[]) {
			pollPads(pads);
			if (!dialog.open) return;
			const said = padLine(pads);
			if (padsSaid.textContent !== said) padsSaid.textContent = said;
		}
	});
}

/**
 * The Graphics section (#2445): a switch per effect this device draws, with the
 * same markup as the settings above it. A tap stores the pick; the Reload
 * button shows while the next boot would differ.
 */
function mountGraphics(dialog: HTMLDialogElement, options: GraphicsOptions) {
	const { link, search, lowPower, booted } = options;
	const reload = dialog.querySelector<HTMLButtonElement>('#graphics-reload')!;
	let off = booted;
	const states = () => graphicsRows(link, search, lowPower, booted, off);
	const rows = states().map(({ id: effect, label }, i) => {
		const id = `graphics-${effect}`;
		const button = document.createElement('button');
		button.type = 'button';
		button.id = id;
		button.setAttribute('role', 'switch');
		button.setAttribute('aria-describedby', `${id}-about`);
		const name = document.createElement('span');
		name.textContent = label;
		const lamp = document.createElement('b');
		lamp.setAttribute('aria-hidden', 'true');
		button.append(name, ' ', lamp);
		const about = document.createElement('p');
		about.id = `${id}-about`;
		about.className = 'settings-about';
		reload.before(button, about);
		button.addEventListener('click', () => {
			off = toggleGraphics(off, effect);
			options.save(off);
			last = i;
			render();
		});
		return { button, lamp, about };
	});
	let last = 0;
	reload.addEventListener('click', () => options.reload());

	function render() {
		const now = states();
		for (const [i, { button, lamp, about }] of rows.entries()) {
			const row = now[i]!;
			button.setAttribute('aria-checked', String(row.on));
			button.disabled = row.locked;
			lamp.textContent = row.on ? 'On' : 'Off';
			about.textContent = row.about;
		}
		const pending = now.some((row) => row.pending);
		// Focus stays on the last-used switch when the Reload button hides (#290).
		if (!pending && reload.contains(document.activeElement)) rows[last]?.button.focus();
		reload.hidden = !pending;
	}
	render();
}

/**
 * The Experimental section (#255): a switch per feature, built from the
 * registry with the same markup as the settings above it. A tap stores the
 * pick; the Reload button shows while the next boot would differ.
 */
function mountExperiments(dialog: HTMLDialogElement, options: ExperimentOptions) {
	const { registry, search, booted } = options;
	const section = dialog.querySelector<HTMLElement>('#experiments')!;
	const reload = section.querySelector<HTMLButtonElement>('#experiments-reload')!;
	const lock = section.querySelector<HTMLButtonElement>('#experiments-lock')!;
	let stored = { ...booted };
	section.hidden = !experimentsShown(options.unlocked, registry.length);
	lock.addEventListener('click', () => options.lock());
	const rows = registry.map((experiment) => {
		const id = `experiment-${experiment.param}`;
		const button = document.createElement('button');
		button.type = 'button';
		button.id = id;
		if (experiment.kind === 'switch') button.setAttribute('role', 'switch');
		button.setAttribute('aria-describedby', `${id}-about`);
		const name = document.createElement('span');
		name.id = `${id}-name`;
		name.textContent = experiment.label;
		const lamp = document.createElement('b');
		lamp.id = `${id}-state`;
		lamp.setAttribute('aria-hidden', 'true');
		// A choice names its option to a screen reader too, by the words on the
		// button so a voice user can say what they see (#1435); a switch says
		// it by aria-checked.
		button.setAttribute(
			'aria-labelledby',
			experiment.kind === 'switch' ? name.id : `${name.id} ${lamp.id}`
		);
		// The space keeps the two words apart in the button's text; a flex row draws none.
		button.append(name, ' ', lamp);
		const about = document.createElement('p');
		about.id = `${id}-about`;
		about.className = 'settings-about';
		reload.before(button, about);
		button.addEventListener('click', () => {
			stored = stepExperiment(stored, experiment);
			options.save(stored);
			render(rows.findIndex((row) => row.button === button));
		});
		return { experiment, button, lamp, about };
	});
	reload.addEventListener('click', () => options.reload());

	function render(changed = -1) {
		let pending = false;
		const states = experimentRows(registry, search, booted, stored);
		for (const [i, { button, lamp, about }] of rows.entries()) {
			const row = states[i]!;
			if (row.checked !== null) button.setAttribute('aria-checked', String(row.checked));
			button.disabled = row.locked;
			lamp.textContent = row.state;
			about.textContent = row.about;
			pending ||= row.pending;
		}
		const hadFocus = reload.contains(document.activeElement) || changed >= 0;
		reload.hidden = !pending;
		// A hidden button drops focus to the page: keep it on the row that was changed (#290).
		if (reload.hidden && hadFocus) {
			const at = focusAfterHide(
				rows.map((row) => row.button.disabled),
				changed < 0 ? rows.length - 1 : changed
			);
			if (at !== null) rows[at]!.button.focus();
		}
	}
	render();
	return { render };
}

/**
 * The Dev section (#2024, #2122, #2160): Start in biome picker, Start on Wave #,
 * Start with Alpha Fighter (#4509), Frame capture switch, Send timings to Mach (#3864) and Keep Protoculture full (#4044).
 * A tap stores the pick; the Reload button shows while the next boot would differ.
 */
function mountDev(dialog: HTMLDialogElement, options: DevOptions) {
	const section = dialog.querySelector<HTMLElement>('#dev-options')!;
	const button = section.querySelector<HTMLButtonElement>('#start-biome')!;
	const lamp = button.querySelector('b')!;
	const about = section.querySelector<HTMLElement>('#start-biome-about')!;
	// Start on Wave # (#4045), a number typed.
	const waveField = section.querySelector<HTMLInputElement>('#start-wave')!;
	const waveAbout = section.querySelector<HTMLElement>('#start-wave-about')!;
	const alphaButton = section.querySelector<HTMLButtonElement>('#start-alpha')!;
	const alphaLamp = alphaButton.querySelector('b')!;
	const alphaAbout = section.querySelector<HTMLElement>('#start-alpha-about')!;
	const perfButton = section.querySelector<HTMLButtonElement>('#perf-capture')!;
	const perfLamp = perfButton.querySelector('b')!;
	const perfAbout = section.querySelector<HTMLElement>('#perf-capture-about')!;
	const timingsButton = section.querySelector<HTMLButtonElement>('#send-timings')!;
	const timingsLamp = timingsButton.querySelector('b')!;
	const timingsAbout = section.querySelector<HTMLElement>('#send-timings-about')!;
	const tankButton = section.querySelector<HTMLButtonElement>('#full-tank')!;
	const tankLamp = tankButton.querySelector('b')!;
	const reload = section.querySelector<HTMLButtonElement>('#dev-reload')!;
	let stored = options.booted;
	let perfStored = options.perfBooted;
	let waveStored = options.waveBooted;
	let alphaStored = options.alphaBooted;
	let lastButton: HTMLElement = button;
	section.hidden = !startBiomeShown(options.unlocked);
	button.addEventListener('click', () => {
		stored = stepStartBiome(stored);
		options.save(stored);
		lastButton = button;
		render();
	});
	/** The wave picked before this typing: `2.5` is no wave, and must not leave its `2` behind. */
	let waveBefore = waveStored;
	waveField.addEventListener('focus', () => (waveBefore = waveStored));
	// Typing takes the old number's place, wherever the click fell in it.
	waveField.addEventListener('click', () => waveField.select());
	waveField.addEventListener('input', () => {
		waveStored = readStartWave(waveField.value) ?? waveBefore;
		options.saveWave(waveStored);
		lastButton = waveField;
		render();
	});
	// Left on something that is no wave, or empty: back to the one that is picked. (Another tab blurs it, still active.)
	waveField.addEventListener('blur', () => {
		waveField.value = String(waveStored);
		render();
	});
	alphaButton.addEventListener('click', () => {
		alphaStored = !alphaStored;
		options.saveAlpha(alphaStored);
		lastButton = alphaButton;
		render();
	});
	perfButton.addEventListener('click', () => {
		perfStored = !perfStored;
		options.savePerf(perfStored);
		lastButton = perfButton;
		render();
	});
	timingsButton.addEventListener('click', () => {
		options.timings.set(!options.timings.row().on);
		render();
	});
	tankButton.addEventListener('click', () => {
		options.fullTank.set(!options.fullTank.on());
		render();
	});
	reload.addEventListener('click', () => options.reload());
	function render() {
		const full = options.fullTank.on();
		tankButton.setAttribute('aria-checked', String(full));
		tankLamp.textContent = full ? 'On' : 'Off';
		const timings = options.timings.row();
		timingsButton.setAttribute('aria-checked', String(timings.on));
		timingsLamp.textContent = timings.on ? 'On' : 'Off';
		timingsAbout.textContent = timings.about;
		const row = startBiomeRow(options.search, options.booted, stored);
		button.disabled = row.locked;
		lamp.textContent = row.label;
		about.textContent = row.about;
		const wave = startWaveRow(
			options.search,
			{ biome: options.booted, wave: options.waveBooted },
			{ biome: stored, wave: waveStored }
		);
		waveField.disabled = wave.locked;
		// Never under the player's typing: what is there may be half a number.
		if (document.activeElement !== waveField) waveField.value = wave.value;
		const refused = !wave.locked && readStartWave(waveField.value) === null;
		waveField.setAttribute('aria-invalid', String(refused));
		waveAbout.textContent = refused ? NO_SUCH_WAVE : wave.about;
		const alpha = startAlphaRow(
			options.search,
			{ biome: options.booted, alpha: options.alphaBooted },
			{ biome: stored, alpha: alphaStored }
		);
		alphaButton.setAttribute('aria-checked', String(alpha.checked));
		alphaButton.disabled = alpha.locked;
		alphaLamp.textContent = alpha.checked ? 'On' : 'Off';
		alphaAbout.textContent = alpha.about;
		const perf = perfCaptureRow(options.search, options.perfBooted, perfStored);
		perfButton.setAttribute('aria-checked', String(perf.checked));
		perfButton.disabled = perf.locked;
		perfLamp.textContent = perf.checked ? 'On' : 'Off';
		perfAbout.textContent = perf.about;
		const pending = row.pending || wave.pending || alpha.pending || perf.pending;
		// Focus stays on the last-used control when the Reload button hides (#290).
		if (!pending && reload.contains(document.activeElement)) lastButton.focus();
		reload.hidden = !pending;
	}
	render();
	return { render };
}

function renderControls(table: HTMLTableElement, rows: ReturnType<typeof controlRows>) {
	const head = ['Action', 'Keys & mouse', 'Gamepad', 'Touch'];
	const cell = (tag: 'th' | 'td', text: string, label?: string) => {
		const element = document.createElement(tag);
		element.textContent = text;
		if (label) element.dataset['device'] = label;
		return element;
	};
	const thead = document.createElement('thead');
	const top = document.createElement('tr');
	for (const text of head) {
		const th = cell('th', text);
		th.scope = 'col';
		top.append(th);
	}
	thead.append(top);
	const tbody = document.createElement('tbody');
	for (const row of rows) {
		const tr = document.createElement('tr');
		const name = cell('th', row.action);
		name.scope = 'row';
		tr.append(
			name,
			cell('td', row.keys, head[1]),
			cell('td', row.pad, head[2]),
			cell('td', row.touch, head[3])
		);
		tbody.append(tr);
	}
	table.replaceChildren(thead, tbody);
}
