/**
 * Options > Graphics (#2445): lasting player settings, on every device, that
 * turn the costlier effects off. Kept free of Babylon so it can be tested in
 * node. Not experiments: nothing here waits for a verdict.
 *
 * A switch only ever turns an effect off. An effect this device would not draw
 * anyway (bloom on a phone, a City lights try-out left at Today) has no row, so
 * nobody who never opens the section sees a change. Each effect stands for the
 * URL words that already switch it off, added at boot over the stored
 * experiments; a word in the link itself still wins for the visit.
 */
import {
	pickCityInk,
	pickCityShadows,
	pickFilmPass,
	pickGlints,
	pickShafts
} from '../core/city/pick';
import { pickBloom } from './bloom/looks';
import { pickCityAir } from './city/cityAir';
import { pickCityLights } from './city/cityLights';
import { pickCityRough } from './city/roughness';
import { pickShadows } from './lighting/looks';

interface Words {
	readonly label: string;
	/** One line under the switch. */
	readonly about: string;
}

export interface GraphicsEffect extends Words {
	/** Its key in the store. */
	readonly id: string;
	/** What it is called on a low-power device that draws a lighter form of it. */
	readonly lite?: Words;
	/** The URL words set to `off` to turn it off. */
	readonly params: readonly string[];
	/** Whether a page with these words draws it. */
	drawn(search: string, lowPower: boolean): boolean;
}

/**
 * The section's rows, top to bottom: what saves the most frame time on a phone
 * first. AN ESTIMATE, not a phone measurement: ranked by the work each adds
 * (render passes, then blended fill and texture reads, then shader sums), from
 * the counts in the PRs that built them. To reorder the menu, move an entry.
 */
export const GRAPHICS: readonly GraphicsEffect[] = [
	{
		// Whole extra passes over the city, on a phone too.
		id: 'shadows',
		label: 'Shadows',
		about: 'Buildings, craft and people cast shadows',
		params: ['shadows', 'cityshadows'],
		drawn: (search) => pickShadows(search) !== 'off' || pickCityShadows(search)
	},
	{
		// Several full-screen passes; a phone never draws it.
		id: 'bloom',
		label: 'Bloom',
		about: 'Engines, beams and explosions glow',
		params: ['bloom'],
		drawn: (search, lowPower) => pickBloom(search, lowPower) !== null
	},
	{
		// One full-screen pass; a phone never draws it.
		id: 'film',
		label: 'Film contrast',
		about: 'Darker darks and richer colours in the city',
		params: ['cityfilm'],
		drawn: (search, lowPower) => pickCityAir(search, lowPower).film && pickFilmPass(search)
	},
	{
		// One or two texture reads for each pixel of street.
		id: 'rough',
		label: 'Road and concrete wear',
		about: 'Roads and walls catch the light in uneven patches',
		params: ['cityrough'],
		drawn: (search, lowPower) => pickCityRough(search, lowPower) !== null
	},
	{
		// The shafts are big blended quads, on a desktop only; a phone's fog is a few sums a pixel.
		id: 'shafts',
		label: 'Light shafts and street fog',
		about: 'Light falls from the city’s ceiling through hazy air',
		lite: {
			label: 'Street fog',
			about: 'Hazy air in the city’s streets, and ceiling lights that glow through it'
		},
		params: ['shafts'],
		drawn: (search) => pickShafts(search)
	},
	{
		// About 20 instructions a pixel.
		id: 'glints',
		label: 'Glints',
		about: 'Windows and car roofs flash as you pass',
		params: ['glints'],
		drawn: (search) => pickGlints(search)
	},
	{
		// About as many as the glints, without their reflection.
		id: 'outlines',
		label: 'City outlines',
		about: 'Dark lines round buildings, cars and street furniture',
		params: ['cityink'],
		drawn: (search) => pickCityInk(search)
	},
	{
		// Next to nothing on a phone, which gets no lamp pools.
		id: 'lights',
		label: 'City lights',
		about: 'Warm windows, street lamps and roof lights',
		params: ['citylights'],
		drawn: (search, lowPower) => pickCityLights(search, lowPower) !== null
	}
];

export const GRAPHICS_KEY = 'robotech.graphics';

/** The ids of the effects the player turned off. */
export type GraphicsOff = readonly string[];

/** What is stored, keeping only effects there are. A missing, blocked or odd store: nothing off. */
export function loadGraphics(store: Pick<Storage, 'getItem'> | null | undefined): GraphicsOff {
	let parsed: unknown;
	try {
		parsed = JSON.parse(store?.getItem(GRAPHICS_KEY) ?? '[]');
	} catch {
		// Private mode, a sandboxed iframe or a hand-edited value: nothing off.
	}
	if (!Array.isArray(parsed)) return [];
	const said = parsed as unknown[];
	return GRAPHICS.map((effect) => effect.id).filter((id) => said.includes(id));
}

/** Never throws: a store that refuses just forgets, and the change holds for this visit. */
export function saveGraphics(
	store: Pick<Storage, 'setItem'> | null | undefined,
	off: GraphicsOff
): void {
	try {
		store?.setItem(GRAPHICS_KEY, JSON.stringify(off));
	} catch {
		// Nothing to do.
	}
}

/** The effects off after a tap on `id`. */
export function toggleGraphics(off: GraphicsOff, id: string): GraphicsOff {
	return off.includes(id) ? off.filter((other) => other !== id) : [...off, id];
}

/** The link's own word for an effect, which holds it for the visit; null when it has none. */
function linkWord(effect: GraphicsEffect, link: string): string | null {
	const params = new URLSearchParams(link);
	const param = effect.params.find((name) => params.has(name));
	return param === undefined ? null : `?${param}=${params.get(param)}`;
}

/**
 * The query the game boots with: `search` (the link and the stored experiments)
 * with each effect in `off` switched off, unless `link`, as typed, speaks to it.
 */
export function bootGraphicsSearch(link: string, search: string, off: GraphicsOff): string {
	const gone = GRAPHICS.filter(
		(effect) => off.includes(effect.id) && linkWord(effect, link) === null
	);
	if (gone.length === 0) return search;
	const params = new URLSearchParams(search);
	for (const effect of gone) for (const param of effect.params) params.set(param, 'off');
	return `?${params.toString()}`;
}

/** What one row of the menu's Graphics section shows. */
export interface GraphicsRow extends Words {
	readonly id: string;
	readonly on: boolean;
	/** The link holds it for this visit: shown, not flippable. */
	readonly locked: boolean;
	/** The next boot would draw something else: the reload button shows. */
	readonly pending: boolean;
}

/**
 * The rows for this device, in GRAPHICS' order: every effect it would draw with
 * nothing turned off, and any the link holds. `booted` is what was off when the
 * page loaded (what is running), `off` what is off now.
 */
export function graphicsRows(
	link: string,
	search: string,
	lowPower: boolean,
	booted: GraphicsOff,
	off: GraphicsOff
): GraphicsRow[] {
	return GRAPHICS.flatMap((effect) => {
		const said = linkWord(effect, link);
		const drawn = effect.drawn(search, lowPower);
		if (!drawn && said === null) return [];
		const { label, about } = (lowPower && effect.lite) || effect;
		const on = said === null ? !off.includes(effect.id) : drawn;
		const pending = said === null && off.includes(effect.id) !== booted.includes(effect.id);
		const words = [about];
		if (said !== null) words.push(`set by the link (${said})`);
		else if (pending) words.push(`${on ? 'on' : 'off'} after reload`);
		return [{ id: effect.id, label, about: words.join(' · '), on, locked: said !== null, pending }];
	});
}
