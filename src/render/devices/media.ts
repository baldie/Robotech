/** Each media query asked for, kept: the browser parses one anew each time it is asked, and some are read every frame (#3414). Its answer stays live. */
const kept = new Map<string, { readonly matches: boolean }>();
let from: unknown;

/** Whether the page matches `query` now; false where it cannot be asked. */
export function matchesMedia(query: string): boolean {
	try {
		// Its type spelt out: the tools' typecheck, which reads this through the model previews, has no DOM.
		const page = globalThis as { matchMedia?: (query: string) => { readonly matches: boolean } };
		if (!page.matchMedia) return false;
		// Another page's (a test's), another's answers.
		if (from !== page.matchMedia) kept.clear();
		from = page.matchMedia;
		let list = kept.get(query);
		if (!list) kept.set(query, (list = page.matchMedia(query)));
		return list.matches;
	} catch {
		return false;
	}
}
