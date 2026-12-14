// The devices the Playwright checks run the game as (#1430). David plays every
// merge on his phone, so the boot check and the visual shots can run a phone
// too, not only a desktop window (on demand only: phoneChecksOn below): touch on, a coarse pointer, no hover, a tall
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

/**
 * Whether the phone checks run (#1430). David's call, 2026-12-14: built but
 * switched off. The boot check and `npm run visual` run them only with
 * `PHONE_CHECKS=1` in the env (or their own flag); the release gate, CI and a
 * plain run never do.
 */
export function phoneChecksOn(env: NodeJS.ProcessEnv = process.env): boolean {
	return env['PHONE_CHECKS'] === '1';
}

/** The devices a boot check runs as when no `--profile` is given. */
export function defaultProfiles(env: NodeJS.ProcessEnv = process.env): readonly Profile[] {
	return phoneChecksOn(env) ? PROFILES : ['desktop'];
}

export function profileOptions(profile: Profile): BrowserContextOptions {
	return profile === 'phone' ? PHONE : DESKTOP;
}

/** `--profile desktop|phone|all`: the devices to boot as, in order. */
export function parseProfile(text: string): readonly Profile[] {
	if (text === 'all') return PROFILES;
	if ((PROFILES as readonly string[]).includes(text)) return [text as Profile];
	throw new Error(`--profile wants ${PROFILES.join(', ')} or all, got "${text}"`);
}
