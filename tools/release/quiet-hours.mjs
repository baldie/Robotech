// Quiet hours, 22:00-06:00 America/Los_Angeles (#944), and Vercel's Ignored
// Build Step: exit 1 builds, exit 0 skips.
//
// Since #1534 no push deploys main (vercel.json), so the deploy workflow
// (deploy-catch-up.yml, catch-up.ts) is the only thing that asks Vercel for a
// build, and it keeps quiet hours and batching itself before it asks: a build
// the step skips still counts toward Vercel's 100 deployments a day. The step
// stays as a backstop for anything else that deploys: only `main` builds, and
// not during quiet hours. It no longer batches: the catch-up already waited
// out the window, so a second check could only cancel the build it asked for.
// The hour comes from Intl, not `TZ=... date`, which falls back to UTC
// silently when tzdata is missing.
//
// Plain .mjs on purpose: Vercel's build image may run a Node without type
// stripping, and this runs before `npm ci`, so node: and globals only.
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export const QUIET_TIME_ZONE = 'America/Los_Angeles';
/** First quiet hour and first hour that builds again, Pacific, 24 h clock. */
export const QUIET_FROM = 22;
export const QUIET_UNTIL = 6;

/**
 * The hour (0-23) on a Pacific wall clock at this instant, PST or PDT.
 * @param {Date} date
 * @returns {number}
 */
export function pacificHour(date) {
	const hour = new Intl.DateTimeFormat('en-US', {
		timeZone: QUIET_TIME_ZONE,
		hour: 'numeric',
		hourCycle: 'h23'
	})
		.formatToParts(date)
		.find((p) => p.type === 'hour')?.value;
	const n = Number(hour);
	if (!Number.isInteger(n) || n < 0 || n > 23) {
		throw new Error(`could not read the ${QUIET_TIME_ZONE} hour (got ${hour})`);
	}
	return n;
}

/**
 * @param {number} hour 0-23, Pacific
 * @returns {boolean}
 */
export function isQuietHour(hour) {
	return hour >= QUIET_FROM || hour < QUIET_UNTIL;
}

/**
 * Whether Vercel should build this ref now.
 * @param {string | undefined} ref VERCEL_GIT_COMMIT_REF
 * @param {Date} now
 * @returns {{ build: boolean, reason: string }}
 */
export function shouldBuild(ref, now) {
	if (ref !== 'main') return { build: false, reason: `skip: ${ref || '(no ref)'} is not main` };
	const hour = pacificHour(now);
	if (isQuietHour(hour)) {
		return {
			build: false,
			reason: `skip: quiet hours (${String(hour).padStart(2, '0')}:xx Pacific); the morning deploy builds main at 06:xx`
		};
	}
	return { build: true, reason: `build: main at ${String(hour).padStart(2, '0')}:xx Pacific` };
}

/**
 * The whole Ignored Build Step: the ref and quiet hours, no network.
 * @param {{ ref: string | undefined, now: Date }} input
 * @returns {Promise<{ build: boolean, reason: string }>}
 */
export async function decideBuild({ ref, now }) {
	return shouldBuild(ref, now);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const { build, reason } = await decideBuild({
		ref: process.env['VERCEL_GIT_COMMIT_REF'],
		now: new Date()
	});
	console.log(reason);
	process.exit(build ? 1 : 0);
}
