/**
 * David's names on screen (#3479, #3492, Decision 0025). A player never reads
 * Veritech, Minmei, Miss Macross, Macross City or a bare SDF-1: they read jet
 * fighter, idol, Miss Idol, City Section 2 and Star Defense Fortress 1 (SDF-1).
 * Code, files and docs keep the old names.
 *
 * Text written for the game uses the new names itself (tools/player-names.test.ts
 * holds it to them). This is for text the game quotes: the build panel's PR
 * titles, renamed as the build is baked, so none of it is in the bundle.
 */

/** The fortress's old name; the "(SDF-1)" inside the new one is not it. */
const OLD_FORTRESS = /(?<!Star Defense Fortress 1 \()\bsdf[\s-]?1\b/;
/** Any of the five old names. */
export const OLD_NAMES = new RegExp(
	`veritech|minm(?:ei|ay)|miss\\s+macross|macross\\s+city|${OLD_FORTRESS.source}`,
	'i'
);

const FORTRESS = 'Star Defense Fortress 1';

/** Whether `at` starts the text or a sentence in it, quotes aside. */
const starts = (text: string, at: number) => /(?:^|[.!?:]\s+)["'“‘(]*$/.test(text.slice(0, at));
const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

/** `text` with the five old names replaced, capitals and possessives kept readable. */
export function newNames(text: string): string {
	return (
		text
			// The Cyclone, Alpha and Beta are not the jet fighter: they keep their own names.
			.replace(/\bVeritech\s+(?=(?:Cyclone|Alpha|Beta)\b)/gi, '')
			.replace(/\bVeritech(?:\s+fighter)?(s?)\b/gi, (_, s: string, at: number, all: string) =>
				starts(all, at) ? `Jet fighter${s}` : `jet fighter${s}`
			)
			.replace(/\bMiss(\s+)Macross\b/gi, (was: string, gap: string) =>
				was === was.toUpperCase() ? `MISS${gap}IDOL` : `Miss${gap}Idol`
			)
			.replace(/\bMacross(\s+)City\b/gi, (was: string, gap: string) =>
				was === was.toUpperCase() ? `CITY${gap}SECTION 2` : `City${gap}Section 2`
			)
			.replace(
				/\b((?:the|an?|her|this|that)\s+)?(?:Lynn\s+)?Minm(?:ei|ay)(['’]s)?/gi,
				(_, article = '', s = '', at: number, all: string) => {
					const word = `${article || (s && !starts(all, at) ? 'the ' : '')}idol${s}`;
					return starts(all, at) ? capital(word) : word;
				}
			)
			.replace(new RegExp(`(?:\\bthe\\s+)?${OLD_FORTRESS.source}(['’]s)?`, 'gi'), (_, s = '') =>
				s ? `${FORTRESS}${s}` : `${FORTRESS} (SDF-1)`
			)
	);
}
