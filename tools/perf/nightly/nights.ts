// `npm run perf:nights` (#3865): what the nightly runs on David's PC said, for
// Mach's report. It reads `nightly/pc.jsonl` on `mach-data` with git, so it
// works in a cloud session, and writes nothing. When the PC was off nothing
// there could say so: it prints the missed line for Mach to add to that file.
//
//   npm run perf:nights             the last seven nights
//   npm run perf:nights -- --all    every one
import { pathToFileURL } from 'node:url';
import { gaps, nightWords, type Night } from './judge.ts';
import { NIGHTS_PATH, readBranch } from './store.ts';

/** The run is over by then on the PC's clock, waiting and hunting included. */
const OVER_BY_HOUR = 6;

/** David's day and hour, wherever this runs. */
export function davidsDay(now: Date): { date: string; hour: number } {
	const part = Object.fromEntries(
		new Intl.DateTimeFormat('en-CA', {
			timeZone: 'America/Los_Angeles',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			hourCycle: 'h23'
		})
			.formatToParts(now)
			.map((p) => [p.type, p.value])
	);
	return { date: `${part['year']}-${part['month']}-${part['day']}`, hour: Number(part['hour']) };
}

/** Nights with no line that are over by `now`: the PC was off, and only a reader can say so. */
export function unsaid(nights: readonly Night[], now: Date): Night[] {
	const { date, hour } = davidsDay(now);
	const tomorrow = new Date(`${date}T12:00:00Z`);
	tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
	return gaps(nights, hour >= OVER_BY_HOUR ? tomorrow.toISOString().slice(0, 10) : date);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const nights = readBranch();
	const more = unsaid(nights, new Date());
	if (!nights.length) console.log('No nightly run on David’s PC yet: he has not installed it.');
	const all = [...nights, ...more];
	for (const n of process.argv.includes('--all') ? all : all.slice(-7)) console.log(nightWords(n));
	if (more.length)
		console.log(
			`\nAdd to ${NIGHTS_PATH} on mach-data:\n${more.map((n) => JSON.stringify(n)).join('\n')}`
		);
}
