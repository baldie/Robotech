// The silence timer's command line (#2794). The rules are in shutdown.ts.
//
//   npm run factory -- check                      `run`, or `exit: <why>` after a shutdown
//   npm run factory -- tick [--dry-run]           Keel, every hour: starts, cancels, or says what is due
//   npm run factory -- remind [--dry-run]         Scout, day 7 and day 13: posts the warning
//   npm run factory -- contact "<where>"          any agent David speaks to in chat
//   npm run factory -- shutdown [--dry-run]       Keel, day 14; refuses unless it is due
//
// `--dry-run` writes nothing; on `shutdown` it lists every scheduled run and
// what would happen to it. If the timer cannot be read, nothing is written and
// the exit code is 1: report it on Roundtable.
import { pathToFileURL } from 'node:url';
import { CLOUD_FOOTER } from './agent-comment.ts';
import { APP, mintInstallationToken } from './app-token.ts';
import { readGithub } from './dispatch.ts';
import {
	all,
	CONTROL_ISSUE,
	contactBody,
	decide,
	factoryStop,
	isContact,
	latest,
	readControl,
	readStop,
	readTimer,
	recordedContact,
	reminderBody,
	SCHEDULED_RUNS,
	shutdownBody,
	shutdownLine,
	timerBody,
	toControl,
	type ControlComment,
	type Decision,
	type RawRow,
	type Stop,
	type Timer
} from './shutdown.ts';
import { restApi } from './status-cli.ts';
import { TRUSTED_AUTHORS, type RestApi } from './status.ts';

/**
 * David's newest sign of life on GitHub after `since`: a comment (a verdict is
 * one), a review comment, a ticket he opened, or any playtest.
 */
export async function githubContact(api: RestApi, since: string): Promise<string | null> {
	const q = `since=${encodeURIComponent(since)}`;
	const [comments, reviews, issues] = await Promise.all([
		all(api, `/issues/comments?${q}&sort=created&direction=asc`),
		all(api, `/pulls/comments?${q}&sort=created&direction=asc`),
		all(api, `/issues?state=all&${q}&sort=created&direction=asc`)
	]);
	const playtest = (r: RawRow) =>
		!r.pull_request &&
		!!r.labels?.some((l) => l.name === 'playtest') &&
		TRUSTED_AUTHORS.includes(r.user?.login ?? '');
	return latest(
		[
			...[...comments, ...reviews].filter((r) => isContact(toControl(r))),
			...issues.filter((r) => playtest(r) || isContact(toControl(r)))
		]
			.map((r) => r.created_at)
			// `since` filters by last edit, so older rows come back too.
			.filter((at) => Date.parse(at) > Date.parse(since))
	);
}

export interface FactoryDeps {
	api: RestApi;
	/** Non-bug tickets left to start, without Keel's and Mach's own. */
	backlog: () => Promise<number[]>;
	/** Non-bug tickets under a live claim and when each began, without Keel's and Mach's own. */
	claimed: () => Promise<{ number: number; since: string | null }[]>;
	now: Date;
	/** The #1064 footer, in a cloud session. */
	footer?: string;
}

/** Runs one verb. Returns what to print and the exit code. */
export async function runFactory(
	verb: string,
	args: string[],
	d: FactoryDeps
): Promise<{ lines: string[]; code: number }> {
	const dry = args.includes('--dry-run');
	const lines: string[] = [];
	const done = (code = 0) => ({ lines, code });
	const sign = (body: string) => (d.footer ? `${body}\n\n${d.footer}` : body);
	const post = async (body: string) => {
		if (dry) lines.push('(dry run) would post on #' + CONTROL_ISSUE + ':', body);
		else {
			await d.api(`/issues/${CONTROL_ISSUE}/comments`, {
				method: 'POST',
				body: { body: sign(body) }
			});
		}
	};

	if (verb === 'check') {
		try {
			const stop = await readStop(d.api);
			lines.push(stop?.kind === 'shutdown' ? `exit: ${shutdownLine(stop)}` : 'run');
		} catch (e) {
			lines.push(`run (the shutdown record could not be read: ${(e as Error).message})`);
		}
		return done();
	}
	if (!['tick', 'remind', 'contact', 'shutdown'].includes(verb)) {
		throw new Error(
			'usage: npm run factory -- check | tick | remind | contact "<where>" | shutdown'
		);
	}

	const where = args.find((a) => !a.startsWith('--'))?.trim() ?? '';
	if (verb === 'contact' && !where) {
		throw new Error('contact needs where David spoke, e.g. "chat with Tower"');
	}

	let control: (ControlComment & { id: number })[];
	let stop: Stop | null;
	let timer: Timer;
	let step: Decision;
	try {
		control = await readControl(d.api);
		stop = factoryStop(control);
		if (verb === 'contact') {
			if (stop?.kind === 'shutdown') lines.push(shutdownLine(stop) + '. Ask him to comment it.');
			else {
				// An unreadable timer must not lose the contact, so record it anyway.
				let running = true;
				try {
					running = readTimer(control).startedAt !== null;
				} catch {
					// Recorded below.
				}
				if (!running) lines.push('no timer is running: nothing to record');
				else {
					await post(contactBody(where));
					lines.push('contact recorded: the timer starts over on the next tick');
				}
			}
			return done();
		}
		timer = readTimer(control);
		const contactAt = timer.startedAt
			? latest([recordedContact(control), await githubContact(d.api, timer.startedAt)])
			: null;
		step = decide({
			stop,
			timer,
			backlog: await d.backlog(),
			claimed: await d.claimed(),
			contactAt,
			now: d.now
		});
	} catch (e) {
		lines.push(
			`UNREADABLE: ${(e as Error).message}`,
			'Nothing was shut down or changed. Report this on Roundtable.'
		);
		return done(1);
	}

	const setTimer = async (startedAt: string | null, why: string) => {
		const body = timerBody(startedAt, why);
		const record = control
			.filter((c) => TRUSTED_AUTHORS.includes(c.author) && c.body.startsWith('<!-- factory-timer'))
			.at(-1);
		if (dry || !record) return post(body);
		await d.api(`/issues/comments/${record.id}`, { method: 'PATCH', body: { body: sign(body) } });
	};

	if (verb === 'remind') {
		if (step.act !== 'remind') {
			lines.push(`no reminder is due (${step.act}${'why' in step ? `: ${step.why}` : ''})`);
			return done();
		}
		await post(reminderBody(step.day, timer.startedAt!, step.shutdownAt));
		lines.push(`day ${step.day} reminder ${dry ? 'due' : 'posted'}; shutdown ${step.shutdownAt}`);
		return done();
	}

	if (verb === 'shutdown') {
		if (dry) {
			const title = {
				stops: 'Stops',
				keeps: 'Keeps running, on purpose',
				unreached: 'Cannot reach'
			};
			for (const reach of ['stops', 'unreached', 'keeps'] as const) {
				lines.push(`${title[reach]}:`);
				for (const r of SCHEDULED_RUNS.filter((r) => r.reach === reach)) {
					lines.push(`  ${r.name} (${r.where}): ${r.how}`);
				}
			}
			lines.push('');
		}
		if (step.act !== 'shutdown') {
			lines.push(`not due (${step.act}${'why' in step ? `: ${step.why}` : ''})`);
			return done(dry ? 0 : 1);
		}
		await post(shutdownBody(step.why));
		lines.push(dry ? 'due now' : 'factory shut down');
		return done();
	}

	// tick
	if (step.act === 'start') {
		await setTimer(step.at, `${step.why[0]!.toUpperCase()}${step.why.slice(1)}.`);
		lines.push(`timer started ${step.at}: ${step.why}`);
	} else if (step.act === 'cancel') {
		await setTimer(null, `${step.why[0]!.toUpperCase()}${step.why.slice(1)}.`);
		lines.push(`timer cancelled: ${step.why}`);
	} else if (step.act === 'remind') {
		lines.push(
			step.late
				? `day ${step.day} reminder is overdue: run \`npm run factory -- remind\` yourself now`
				: `day ${step.day} reminder is due: ask Scout on Roundtable to reach David and run \`npm run factory -- remind\``
		);
	} else if (step.act === 'shutdown') {
		lines.push(`day 14: ${step.why}. Run \`npm run factory -- shutdown\``);
	} else lines.push(`nothing to do: ${step.why}`);
	return done();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	try {
		const [verb = '', ...args] = process.argv.slice(2);
		const now = new Date();
		const { token } = await mintInstallationToken();
		// One read of the queue serves both the backlog and the claims.
		let read: ReturnType<typeof readGithub> | undefined;
		const queue = () => (read ??= readGithub(APP.repo, token, now));
		const { lines, code } = await runFactory(verb, args, {
			api: restApi(APP.repo, token),
			backlog: async () => (await queue()).backlog,
			claimed: async () => (await queue()).claimed,
			now,
			...(process.env['CLAUDE_CODE_REMOTE'] ? { footer: CLOUD_FOOTER } : {})
		});
		console.log(lines.join('\n'));
		process.exitCode = code;
	} catch (e) {
		console.error(`factory: ${(e as Error).message}`);
		process.exitCode = 1;
	}
}
