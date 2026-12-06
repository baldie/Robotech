// What the boot check treats as a failure, kept apart from Playwright so it
// can be unit tested (spec §4).

/**
 * Console errors that do not mean a broken build. Keep this short: add an entry
 * only for noise actually seen, with the reason it is harmless.
 */
export const ALLOWED_CONSOLE: RegExp[] = [];

export function unexpectedErrors(messages: string[], allow: RegExp[] = ALLOWED_CONSOLE): string[] {
	return messages.filter((m) => !allow.some((re) => re.test(m)));
}

/** A reason when the page landed somewhere that is not the game, else null. */
export function diagnoseUrl(finalUrl: string): string | null {
	let url: URL;
	try {
		url = new URL(finalUrl);
	} catch {
		return null;
	}
	if (url.hostname === 'vercel.com' && /^\/(sso-api|login)/.test(url.pathname)) {
		return 'The deployment is behind Vercel Authentication. Set the VERCEL_AUTOMATION_BYPASS_SECRET Actions secret (Vercel → Project → Settings → Deployment Protection → Protection Bypass for Automation).';
	}
	return null;
}
