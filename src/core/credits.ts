/**
 * In-game credits parser (#3411): turns `CREDITS.md` (served as `/credits.txt`)
 * into structured sections for the Earth ending's credits roll, keeping one
 * source of truth so a new credit appears in both `/credits.txt` and the roll.
 *
 * Engine-free, DOM-free.
 */

export interface CreditEntry {
	readonly role: string;
	readonly credit: string;
}

export interface CreditSection {
	readonly title: string;
	readonly entries: readonly CreditEntry[];
}

export interface ParsedCredits {
	/** The fan-project notice (#2161), read from the opening of CREDITS.md. */
	readonly notice: string;
	readonly sections: readonly CreditSection[];
}

/** Fallback notice if `/credits.txt` cannot be fetched (e.g. offline mid-run). */
export const FALLBACK_NOTICE =
	'Robocross: City Adrift is an unofficial, noncommercial fan game. It is independent of and not endorsed by the owners of Robotech or Macross. All third-party rights remain with their respective owners. Rights holders: contact@pocketsquire.com.';

/** Strips markdown formatting, issue tags, and raw URLs so credits read cleanly on screen. */
function cleanText(raw: string): string {
	return raw
		.replace(/\s*\(https?:\/\/[^)]+\)/g, '')
		.replace(/https?:\/\/\S+/g, '')
		.replace(/\*\*([^*]+)\*\*/g, '$1')
		.replace(/`([^`]+)`/g, '$1')
		.replace(/\s*\((?:[^)]*#\d+[^)]*)\)/g, '')
		.replace(/\s*—\s*$/, '')
		.replace(/\s{2,}/g, ' ')
		.trim();
}

/** Strips trailing licence boilerplate after attribution for a clean credit line. */
function cleanAttribution(raw: string): string {
	const cleaned = cleanText(raw)
		.replace(/^This work is based on\s+/i, '')
		.replace(/^Based on\s+/i, '')
		.replace(/,?\s*licensed under\s+[^,.]+.*$/i, '')
		.replace(/,?\s*from\s+Cults\b.*$/i, '')
		.replace(/\s{2,}/g, ' ')
		.replace(/[.,;:\s]+$/, '')
		.trim();
	return cleaned;
}

/** True for lines inside verbatim MIT License blocks repeated in CREDITS.md. */
function isLicenseBoilerplate(line: string): boolean {
	return (
		/^MIT License$/i.test(line) ||
		/^Permission is hereby granted/i.test(line) ||
		/^The above copyright notice/i.test(line) ||
		/^THE SOFTWARE IS PROVIDED/i.test(line) ||
		/^AUTHORS OR COPYRIGHT HOLDERS/i.test(line) ||
		/^OUT OF OR IN CONNECTION/i.test(line) ||
		/^furnished to do so/i.test(line) ||
		/^copies of the Software/i.test(line) ||
		/^of this software and associated/i.test(line) ||
		/^to use, copy, modify/i.test(line) ||
		/^IMPLIED, INCLUDING BUT/i.test(line) ||
		/^LIABILITY, WHETHER IN AN/i.test(line) ||
		/^SOFTWARE\.?$/i.test(line) ||
		/^all copies or substantial/i.test(line) ||
		/^the rights to use/i.test(line) ||
		/^in the Software without/i.test(line) ||
		/^FITNESS FOR A PARTICULAR/i.test(line) ||
		/^CLAIM, DAMAGES OR OTHER/i.test(line) ||
		/^TORT OR OTHERWISE/i.test(line) ||
		/^to deal in the Software/i.test(line) ||
		/^subject to the following/i.test(line)
	);
}

/** Splits a markdown table row `| a | b | c |` into trimmed cell texts. */
function tableCells(line: string): string[] {
	return line
		.replace(/^\|/, '')
		.replace(/\|$/, '')
		.split(/(?<!\\)\|/)
		.map((c) => c.replace(/\\\|/g, '|').trim());
}

/** True for a markdown table separator row `|---|---|`. */
const isSeparator = (line: string) => /^\|[\s:-]+(\|[\s:-]+)*\|?$/.test(line);

/** Extracts credit entries from a block of lines under a `##` or `###` heading. */
function extractBlock(lines: readonly string[], heading: string): CreditEntry[] {
	const entries: CreditEntry[] = [];
	const seen = new Set<string>();
	const add = (role: string, credit: string) => {
		const r = cleanText(role);
		const c = cleanText(credit);
		if (!r && !c) return;
		const key = `${r.toLowerCase()}|${c.toLowerCase()}`;
		if (seen.has(key)) return;
		seen.add(key);
		entries.push({ role: r, credit: c });
	};

	// 1. Parse markdown tables first (they carry structured work + author columns).
	let inTable = false;
	let itemCol = 0;
	let authorCol = 1;
	for (let i = 0; i < lines.length; i++) {
		const trimmed = lines[i]!.trim();
		if (!trimmed.startsWith('|')) {
			inTable = false;
			continue;
		}
		const cells = tableCells(trimmed);
		if (!inTable) {
			if (i + 1 < lines.length && isSeparator(lines[i + 1]!.trim())) {
				inTable = true;
				const lower = cells.map((c) => c.toLowerCase());
				const foundAuthor = lower.findIndex((c) =>
					['author', 'publisher', 'copyright'].includes(c)
				);
				const foundItem = lower.findIndex((c) =>
					['model', 'models', 'asset', 'work', 'packs', 'original', 'effect', 'used for'].includes(
						c
					)
				);
				authorCol = foundAuthor >= 0 ? foundAuthor : Math.min(1, cells.length - 1);
				itemCol = foundItem >= 0 ? foundItem : 0;
				i++; // Skip separator row.
			}
			continue;
		}
		if (isSeparator(trimmed)) continue;
		const item = cells[itemCol] ?? '';
		const author = cells[authorCol] ?? '';
		if (item || author) add(item || heading, author);
	}

	// 2. Parse blockquotes (`> This work is based on ...`, `> "..." by ...`).
	let inLicense = false;
	for (const raw of lines) {
		const trimmed = raw.trim();
		if (!trimmed.startsWith('>')) {
			inLicense = false;
			continue;
		}
		const body = trimmed.replace(/^>\s?/, '').trim();
		if (!body) continue;
		if (/^MIT License$/i.test(body)) {
			inLicense = true;
			continue;
		}
		if (inLicense || isLicenseBoilerplate(body) || /^Copyright\s*\(c\)/i.test(body)) continue;
		const cleaned = cleanAttribution(body);
		if (!cleaned) continue;
		// Skip if a table in this subsection already credited the same author/work.
		const lower = cleaned.toLowerCase();
		const already = entries.some(
			(e) =>
				(e.credit && lower.includes(e.credit.toLowerCase())) ||
				(e.role && lower.includes(e.role.toLowerCase()))
		);
		if (!already) add(heading, cleaned);
	}

	// 3. Fallback when a subsection has no table and no blockquote (e.g. CGTrader, LUX ART STUDIOS, David's pilot).
	if (entries.length === 0) {
		const paragraphs = lines
			.map((l) => l.trim())
			.filter(
				(l) =>
					l &&
					!l.startsWith('`assets/') &&
					!l.startsWith('`public/') &&
					!l.startsWith('**Agents:') &&
					!l.startsWith('- ')
			);
		const joined = cleanText(paragraphs.join(' '));
		if (joined) {
			const creditMatch = /Credit:\s*([^.]+)/i.exec(joined);
			const byMatch = /\bby\s+([A-Z0-9][A-Za-z0-9 _.-]{1,40})/.exec(heading);
			if (creditMatch) add(heading, creditMatch[1]!.trim());
			else if (byMatch) add(heading, byMatch[1]!.trim());
			else if (/made for this project|Nothing to credit/i.test(joined))
				add(heading, 'Original project asset');
			else add(heading, joined.split(/(?<=\.)\s+/)[0] ?? joined);
		}
	}

	return entries;
}

/**
 * Parses `CREDITS.md` (served verbatim at `/credits.txt`) into the fan-project
 * notice and credit sections for the in-game roll.
 */
export function parseCredits(markdown: string): ParsedCredits {
	const lines = markdown.replace(/\r\n/g, '\n').split('\n');

	// Extract the fan-project notice: the first non-empty paragraph under `# Credits`.
	const noticeLines: string[] = [];
	let seenTitle = false;
	let readingNotice = false;
	for (const raw of lines) {
		const trimmed = raw.trim();
		if (trimmed.startsWith('## ')) break;
		if (trimmed.startsWith('# ')) {
			seenTitle = true;
			continue;
		}
		if (!seenTitle) continue;
		if (!trimmed) {
			if (readingNotice) break;
			continue;
		}
		readingNotice = true;
		noticeLines.push(trimmed);
	}
	const notice = cleanText(noticeLines.join(' ')) || FALLBACK_NOTICE;

	// Group into `## ` sections, and inside each section split by `### ` subsections.
	const rawSections: { title: string; lines: string[] }[] = [];
	for (const raw of lines) {
		if (raw.startsWith('## ')) {
			rawSections.push({ title: cleanText(raw.slice(3)), lines: [] });
		} else if (rawSections.length > 0) {
			rawSections[rawSections.length - 1]!.lines.push(raw);
		}
	}

	const sections: CreditSection[] = [];
	for (const sec of rawSections) {
		const subs: { heading: string; lines: string[] }[] = [{ heading: '', lines: [] }];
		for (const line of sec.lines) {
			if (line.startsWith('### ')) {
				subs.push({ heading: cleanText(line.slice(4)), lines: [] });
			} else {
				subs[subs.length - 1]!.lines.push(line);
			}
		}

		const entries: CreditEntry[] = [];
		const hasSubsections = subs.length > 1;
		for (const sub of subs) {
			// Skip lead-in commentary of a section that has subsections, unless it holds a table or blockquote.
			const hasStructured = sub.lines.some((l) => {
				const t = l.trim();
				return t.startsWith('|') || t.startsWith('>');
			});
			if (!sub.heading && hasSubsections && !hasStructured) continue;
			entries.push(...extractBlock(sub.lines, sub.heading || sec.title));
		}

		if (entries.length > 0) sections.push({ title: sec.title, entries });
	}

	return { notice, sections };
}
