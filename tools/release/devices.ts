// The devices the Playwright checks run the game as (#1430). David plays every
// merge on his phone, so the boot check and the visual shots run a phone too,
// not only a desktop window: touch on, a coarse pointer, no hover, a tall
// narrow screen at a high device pixel ratio.
import { devices, type BrowserContextOptions } from 'playwright';

export type Profile = 'desktop' | 'phone';

export const PROFILES: readonly Profile[] = ['desktop', 'phone'];

/** A desktop window, as every check ran before #1430. */
export const DESKTOP: BrowserContextOptions = {
	viewport: { width: 1280, height: 720 },
	deviceScaleFactor: 1
};

/**
 * A mid-range Android held upright: Playwright's Pixel 7, 412×915 at DPR
 * 2.625 (412×839 of it the page's), touch on, mobile viewport, its user agent.
 * The game reads it as a phone by `(hover: none) and (pointer: coarse)`
 * (src/render/devices/phone.ts), so its touch controls and the phone budget
 * are what run.
 */
export const PHONE: BrowserContextOptions = { ...devices['Pixel 7']! };

export function profileOptions(profile: Profile): BrowserContextOptions {
	return profile === 'phone' ? PHONE : DESKTOP;
}

export function parseProfile(text: string): Profile {
	if ((PROFILES as readonly string[]).includes(text)) return text as Profile;
	throw new Error(`--profile wants ${PROFILES.join(' or ')}, got "${text}"`);
}
