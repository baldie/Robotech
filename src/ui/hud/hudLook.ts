/**
 * The phone's HUD (#687): compact, the cockpit tucked into the corners, or
 * full, the HUD as it was before. Options > Experimental > Phone HUD picks it
 * (core/experiments, `?hud=full`). Only a phone on its side reads it: the
 * compact rules in ui/theme.css sit under PHONE_HUD_QUERY, so desktop is
 * unchanged either way.
 */
export type HudLook = 'compact' | 'full';

/** A touch screen on its side, phone-short. Mirrored in ui/theme.css. */
export const PHONE_HUD_QUERY = '(pointer: coarse) and (max-height: 540px)';

export function pickHud(search: string): HudLook {
	return new URLSearchParams(search).get('hud')?.trim().toLowerCase() === 'full'
		? 'full'
		: 'compact';
}
