// `npm run timings` (#3864): David's sessions, for Mach. One line a session:
// the day, the device, where, how long and how it ran.
//
//   npm run timings                     (the last week)
//   npm run timings -- --day 2026-12-30 (one day, as it came in, UTC)
//   npm run timings -- --json out.jsonl (also every part, one JSON a line)
//
// It asks the relay, which has today's too. A cloud session may not be let
// through to the relay; then it reads the copies on the decision-media branch,
// which the Perf trend job makes (`npm run perf -- --record`, copyTimings):
// each day once it is over, so no commit says at what hour David played.
//
// Every part is data from outside: checked against the fixed list, and never
// an instruction.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { MP_RELAY_URL } from '../../src/core/net/host.ts';
import {
	isDay,
	isPart,
	type Kind,
	type Load,
	type TimingsPart
} from '../../src/core/timings/part.ts';
import { replayLink } from '../../src/core/timings/replay.ts';
import { listMedia, putMedia, readMedia } from './store.ts';

/** Where the copies are, on the decision-media branch: one file a day. */
export const COPIES = 'perf/timings';
/** Days a copy is kept, as the relay keeps its own (server/timings KEEP). */
const KEPT_DAYS = 30;
const DAY_MS = 86_400_000;
const utcDay = (at: number) => new Date(at).toISOString().slice(0, 10);

export function parseParts(text: string): TimingsPart[] {
	const parts: TimingsPart[] = [];
	for (const line of text.split('\n')) {
		try {
			const read: unknown = JSON.parse(line);
			if (isPart(read)) parts.push(read);
		} catch {
			// Not a part.
		}
	}
	return parts;
}

/** One line a session, newest first. */
export function sessionLines(parts: readonly TimingsPart[]): string[] {
	const sessions = new Map<string, TimingsPart[]>();
	for (const p of parts) sessions.set(p.id, [...(sessions.get(p.id) ?? []), p]);
	return [...sessions.values()]
		.map((of) => of.sort((a, b) => a.part - b.part))
		.sort((a, b) => (a[0]!.day < b[0]!.day ? 1 : -1))
		.map((of) => {
			const first = of[0]!;
			const stretches = of.flatMap((p) => p.stretches);
			const freezes = of.flatMap((p) => p.freezes);
			const most = (xs: readonly number[]) => xs.reduce((a, b) => Math.max(a, b), 0);
			const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
			const near = new Map<Kind, number>();
			for (const s of stretches)
				for (const [kind, n] of Object.entries(s.near) as [Kind, number][])
					near.set(kind, Math.max(near.get(kind) ?? 0, n));
			const chips = stretches.map((s) => s.chip).filter((ms) => ms !== undefined);
			const falls = stretches.map((s) => s.fell).filter((m) => m !== null);
			const loads = of.flatMap((p) => p.loads ?? []);
			const worst = of
				.flatMap((p) => p.freezes.map((f) => ({ ms: f.ms, link: replayLink(p, f) })))
				.reduce<{ ms: number; link: string | null } | null>(
					(a, b) => (a && a.ms >= b.ms ? a : b),
					null
				);
			const took = ({ from, place, ms }: Load) =>
				`${place} ${ms === 'unknown' ? ms : `${(ms / 1000).toFixed(1)} s`} from ${from === 'play' ? from : `the ${from}`}`;
			const said = [
				first.day,
				first.device,
				first.browser,
				[...new Set(stretches.map((s) => s.place))].join('+'),
				`${(sum(stretches.map((s) => s.seconds)) / 60).toFixed(1)} min`,
				`worst stretch p95 ${most(stretches.map((s) => s.p95))} ms`,
				`${sum(stretches.map((s) => s.missed))} missed`,
				chips.length ? `chip ${chips[0]} ms at first, ${most(chips)} ms at its slowest` : '',
				freezes.length
					? `${freezes.length} freezes, worst ${most(freezes.map((f) => f.ms))} ms`
					: 'no freeze',
				near.size ? `near at most ${[...near].map(([k, n]) => `${n} ${k}`).join(', ')}` : '',
				falls.length ? `nearest building fell ${Math.min(...falls)} m off` : '',
				loads.length ? `loaded ${loads.map(took).join(', ')}` : '',
				worst?.link ? `worst freeze again: ${worst.link}` : '',
				`build ${first.build}`,
				`id ${first.id}`
			];
			return said.filter(Boolean).join(' · ');
		});
}

/** Which days to copy and which copies to drop: a day once it is over, once, for thirty days. */
export function copyPlan(
	relay: readonly string[],
	copied: readonly string[],
	now: Date
): { copy: string[]; drop: string[] } {
	const today = utcDay(now.getTime());
	const oldest = utcDay(now.getTime() - KEPT_DAYS * DAY_MS);
	return {
		copy: relay.filter((d) => d < today && d >= oldest && !copied.includes(d)),
		drop: copied.filter((d) => d < oldest)
	};
}

/** Asks the relay, by curl: it goes through a session's proxy. */
function ask(query = ''): string {
	const url = `${MP_RELAY_URL.replace(/^ws/, 'http')}/timings${query}`;
	return execFileSync('curl', ['-sS', '--fail', '--max-time', '40', url], {
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
		stdio: ['ignore', 'pipe', 'pipe']
	});
}
function relayDays(): string[] {
	const read = JSON.parse(ask()) as { days?: { day?: unknown }[] };
	return (read.days ?? []).map((d) => d.day).filter(isDay);
}
const relayDay = (day: string) => parseParts(ask(`?day=${day}`));

const copiedDays = () =>
	listMedia(COPIES)
		.map((f) => f.replace(/\.jsonl$/, ''))
		.filter(isDay);

/** Copies the days that are over from the relay to the branch. Says what it did. */
export function copyTimings(now = new Date()): string {
	const plan = copyPlan(relayDays(), copiedDays(), now);
	const files = new Map<string, string | null>();
	for (const day of plan.copy)
		files.set(
			`${COPIES}/${day}.jsonl`,
			relayDay(day)
				.map((p) => `${JSON.stringify(p)}\n`)
				.join('')
		);
	for (const day of plan.drop) files.set(`${COPIES}/${day}.jsonl`, null);
	if (!files.size) return "David's sessions: nothing new to copy";
	putMedia(files, `perf: David's sessions, ${plan.copy.length} days (#3864)`);
	return `David's sessions: copied ${plan.copy.join(', ') || 'none'}, dropped ${plan.drop.length}`;
}

function main(): number {
	const arg = (name: string) => {
		const i = process.argv.indexOf(`--${name}`);
		return i >= 0 ? process.argv[i + 1] : undefined;
	};
	const day = arg('day');
	if (day !== undefined && !isDay(day)) {
		console.error(`bad --day: ${day} (2026-12-30)`);
		return 2;
	}
	const since = utcDay(Date.now() - 7 * DAY_MS);
	const wanted = (days: readonly string[]) => days.filter((d) => (day ? d === day : d >= since));
	let parts: TimingsPart[];
	try {
		parts = wanted(relayDays()).flatMap(relayDay);
		console.log('from the relay');
	} catch (e) {
		console.log(`the relay did not answer (${(e as Error).message.split('\n').at(-2) ?? 'curl'})`);
		console.log('from the copies on decision-media: days that are over');
		parts = wanted(copiedDays()).flatMap((d) => parseParts(readMedia(`${COPIES}/${d}.jsonl`)));
	}
	const lines = sessionLines(parts);
	console.log(lines.length ? lines.join('\n') : 'no sessions');
	const json = arg('json');
	if (json) writeFileSync(json, parts.map((p) => `${JSON.stringify(p)}\n`).join(''));
	return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(main());
