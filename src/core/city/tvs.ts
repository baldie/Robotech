/**
 * TVs left on (#1059, Options > Experimental, off by default): in an
 * evacuated building a television is still on, showing the Miss Macross
 * broadcast, until the building's power dies.
 *
 * The cloud-buildable version, on today's offices: with it on, each break
 * room takes one TV on a low sideboard against a wall (core/city/office
 * places it, after everything else, so the rest of the floor is as it was).
 * Its screen is lit with the broadcast's title card (render/city/tvView):
 * lettering and a sunburst only, in the billboard's hand (#271). No
 * character, no likeness, no song, nothing from the show.
 *
 * When the building is wrecked (#531, its `wounded` stage) the picture rolls,
 * shows static for `TV_DEATH.static` seconds and goes dark, as #626's lights
 * go out. Engine-free.
 */
import type { Placement } from './dressing';
import type { ItemRef } from './kits';

/** The television and what it stands on: the furniture kit's (#318). */
export const TV_ITEM: ItemRef = 'furniture/tv';
export const TV_STAND: ItemRef = 'furniture/sideboard';

/**
 * The screen on the TV model, in its own metres: x across, y up from its
 * foot, z out of its face (+z). Measured off the baked furniture kit: the
 * glass is at z 0.032, recessed 1 cm into a bezel whose face is at 0.042; the
 * lit card lies 4 mm proud of the glass, inside the recess.
 */
export const TV_SCREEN = { x0: -0.679, x1: 0.679, y0: 0.093, y1: 0.752, z: 0.036 } as const;

/** Pacing guesses, not yet seen by David (Taste.md). */
export const TV_DEATH = {
	/** Seconds the picture rolls when the power goes. */
	roll: 0.3,
	/** Then seconds of static, then dark (the idea's 0.6 s). */
	static: 0.6
} as const;

/** The whole death, seconds. */
export const TV_DEATH_TOTAL = TV_DEATH.roll + TV_DEATH.static;

let leftOn = false;

/**
 * Switched once at boot from the link (`?tvs=on`, the Options toggle's word):
 * every office floor planned after it gets its break rooms' TVs. The floors
 * are cached per building, so it is set before the city is built and never
 * after; tests set it and reset it around themselves.
 */
export function setTvsLeftOn(on: boolean): void {
	leftOn = on;
}

export function tvsLeftOn(): boolean {
	return leftOn;
}

/** TVs left on (#1059): `?tvs=on`, off by default (Options > Experimental). */
export function pickTvs(search: string): boolean {
	const raw = new URLSearchParams(search).get('tvs')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/** A lit screen in the world: its centre, facing out along `yaw` (0 = +z), and its size. */
export interface TvScreen {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly width: number;
	readonly height: number;
}

/** The screens of every TV in `placements` that is on, where they are in the world. */
export function tvScreens(placements: readonly Placement[]): TvScreen[] {
	const out: TvScreen[] = [];
	for (const p of placements) {
		if (p.item !== TV_ITEM) continue;
		const s = p.scale;
		const cx = ((TV_SCREEN.x0 + TV_SCREEN.x1) / 2) * s,
			cz = TV_SCREEN.z * s;
		// Local x is (cos yaw, -sin yaw) on plan, local z (sin yaw, cos yaw): as office.ts stamps.
		const c = Math.cos(p.yaw),
			n = Math.sin(p.yaw);
		out.push({
			x: p.x + c * cx + n * cz,
			y: p.y + ((TV_SCREEN.y0 + TV_SCREEN.y1) / 2) * s,
			z: p.z - n * cx + c * cz,
			yaw: p.yaw,
			width: (TV_SCREEN.x1 - TV_SCREEN.x0) * s,
			height: (TV_SCREEN.y1 - TV_SCREEN.y0) * s
		});
	}
	return out;
}

/**
 * What a screen shows `since` seconds after its building's power died
 * (negative or null: it never has): the card, the roll, static, or dark.
 */
export type TvPhase = 'on' | 'roll' | 'static' | 'dark';
export function tvPhase(since: number | null): TvPhase {
	if (since === null || since < 0) return 'on';
	if (since < TV_DEATH.roll) return 'roll';
	if (since < TV_DEATH_TOTAL) return 'static';
	return 'dark';
}
