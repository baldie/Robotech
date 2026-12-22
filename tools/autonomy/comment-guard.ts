// The comment rules `gh:app` enforces itself (#2626), so no agent has to
// remember them: a body whose first line is a lone capital letter is refused
// (that is how David answers a decision card), and in a cloud session a body
// with no agent marker gets the #1064 footer appended, once.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLOUD_FOOTER, hasAgentFooter } from './agent-comment.ts';

export interface GuardIO {
	readFile: (path: string) => string;
	/** Writes a rewritten body to a new file and returns its path. */
	writeTemp: (content: string, name: string) => string;
}

export const nodeGuardIO: GuardIO = {
	readFile: (path) => readFileSync(path, 'utf8'),
	writeTemp: (content, name) => {
		const path = join(mkdtempSync(join(tmpdir(), 'gh-app-')), name);
		writeFileSync(path, content);
		return path;
	}
};

export type Guarded = { args: string[] } | { error: string };

const BODY_ENDPOINT =
	/^\/?(?:repos\/[^/]+\/[^/]+\/)?(?:issues(?:\/\d+(?:\/comments)?|\/comments\/\d+)?|pulls(?:\/\d+(?:\/(?:reviews|comments|comments\/\d+|reviews\/\d+(?:\/events)?))?|\/comments\/\d+)?)\/?$/;

/** The first line of a body is one capital letter and nothing else. */
export function loneCapitalFirstLine(body: string): boolean {
	const first = body.trimStart().split(/\r?\n/, 1)[0] ?? '';
	return /^[A-Z]$/.test(first.trim());
}

const STDIN =
	'gh:app refused: it cannot check a body read from stdin. Write the body to a file and pass it with -F body=@<file>.';

const REFUSAL =
	'gh:app refused: the body starts with a lone capital letter on its own line. ' +
	'The verdict lock reads that as David answering a decision card. Start with a word or a sentence.';

/** Appends the cloud footer unless the body already carries an agent marker. */
export function withFooter(body: string, cloud: boolean): string {
	// Only a signature counts: `PR #` or `Closes #` in the text must not skip it.
	if (!cloud || hasAgentFooter(body)) return body;
	return `${body.replace(/\s+$/, '')}\n\n${CLOUD_FOOTER}\n`;
}

function checkBody(body: string, cloud: boolean): { body: string } | { error: string } {
	if (loneCapitalFirstLine(body)) return { error: REFUSAL };
	return { body: withFooter(body, cloud) };
}

/**
 * Checks `gh api` arguments that write a comment, review, issue or PR body.
 * Anything else passes through untouched. Handles `-f body=…`, `-F body=@file`
 * and `--input file` (a JSON body).
 */
export function guardGhArgs(rawArgs: string[], cloud: boolean, io: GuardIO = nodeGuardIO): Guarded {
	if (rawArgs[0] !== 'api') return { args: rawArgs };
	// Split the attached forms (`-fbody=A`, `--field=body=A`, `--input=f`) apart.
	const args = rawArgs.flatMap((a) => {
		const long = /^(--(?:field|raw-field|input))=([\s\S]*)$/.exec(a);
		if (long) return [long[1]!, long[2]!];
		const short = /^(-[fF])([^-][\s\S]*)$/.exec(a);
		return short ? [short[1]!, short[2]!] : [a];
	});
	let method: string | undefined;
	let endpoint: string | undefined;
	let hasField = false;
	for (let i = 1; i < args.length; i++) {
		const a = args[i]!;
		if (a === '-X' || a === '--method') method = args[++i];
		else if (a.startsWith('--method=')) method = a.slice(9);
		else if (/^-X./.test(a)) method = a.slice(2);
		else if (['-f', '-F', '--field', '--raw-field'].includes(a)) {
			hasField = true;
			i++;
		} else if (
			['-H', '--header', '--jq', '-q', '--input', '-t', '--template', '--cache'].includes(a)
		)
			i++;
		else if (!a.startsWith('-') && endpoint === undefined) endpoint = a;
	}
	method = (method ?? (hasField || args.includes('--input') ? 'POST' : 'GET')).toUpperCase();
	if (method === 'GET' || method === 'DELETE' || endpoint === undefined) return { args };
	const path = endpoint.split('?')[0]!;
	if (!BODY_ENDPOINT.test(path)) return { args };

	const out = [...args];
	for (let i = 1; i < out.length; i++) {
		const a = out[i]!;
		if (['-f', '-F', '--field', '--raw-field'].includes(a)) {
			const spec = out[i + 1] ?? '';
			const m = /^body=([\s\S]*)$/.exec(spec);
			if (m) {
				const typed = a === '-F' || a === '--field';
				const fromFile = typed && m[1]!.startsWith('@');
				if (fromFile && m[1] === '@-') return { error: STDIN };
				let body = m[1]!;
				if (fromFile) {
					try {
						body = io.readFile(m[1]!.slice(1));
					} catch {
						return { args };
					}
				}
				const r = checkBody(body, cloud);
				if ('error' in r) return r;
				if (r.body !== body) {
					out[i + 1] = fromFile ? `body=@${io.writeTemp(r.body, 'body.md')}` : `body=${r.body}`;
				}
			}
			i++;
		} else if (a === '--input') {
			const file = out[i + 1] ?? '';
			if (file === '-') return { error: STDIN };
			let json: Record<string, unknown>;
			try {
				json = JSON.parse(io.readFile(file)) as Record<string, unknown>;
			} catch {
				return { args };
			}
			if (typeof json['body'] === 'string') {
				const r = checkBody(json['body'], cloud);
				if ('error' in r) return r;
				if (r.body !== json['body']) {
					out[i + 1] = io.writeTemp(JSON.stringify({ ...json, body: r.body }), 'input.json');
				}
			}
			i++;
		}
	}
	return { args: out };
}
