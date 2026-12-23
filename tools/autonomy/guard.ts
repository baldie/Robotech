// PreToolUse hook on Bash (#2629, item 2 of #2307). Claude Code runs it before
// every shell command in this repo, on David's PC and in cloud sessions. It
// refuses five things, each with one line naming the right command:
//
//   - plain `gh` (agents act as the app: `npm run gh:app --`)
//   - printing the app key from the environment (ROBOTECH_APP_PEM)
//   - touching ~/.robotech-runner/ (the app key's folder)
//   - `--port` on dev, preview or vite (both ports are pinned, see CLAUDE.md)
//   - writing `.github/workflows/` through the shell (the Edit and Write tools
//     are denied in `.claude/settings.json`)
//
// Exit 2 with the message on stderr blocks the call; any other exit lets it
// run, so a crash here never blocks work. Set ROBOTECH_GUARD=off in the shell
// that starts Claude Code to switch it off (David's own sessions).
//
// Run with plain `node` (type stripping, no tsx start-up): keep this file free
// of enums, parameter properties and imports that need a bundler.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

interface Word {
	/** The word with quotes removed. */
	text: string;
	/** The same, minus anything inside single quotes, which the shell never expands. */
	live: string;
}

const REFUSE = {
	gh: 'Plain gh acts as David. Use `npm run -s gh:app -- api <endpoint>` instead (CLAUDE.md, "Never act as David on GitHub").',
	pem: 'Never print the app key. `npm run -s gh:app -- …` reads ROBOTECH_APP_PEM itself; `npx tsx tools/autonomy/app-token.ts --check` proves it works.',
	runner:
		'Never read ~/.robotech-runner/ (the app key). `npm run -s gh:app -- …` uses it for you; `npx tsx tools/autonomy/app-token.ts --check` proves it works.',
	port: 'Never pass --port: both ports are pinned (dev 5173, preview 4173). Run `npm run dev` or `npm run preview` as they are.',
	workflows:
		'Never edit .github/workflows/ (CLAUDE.md). Describe the change in the PR or a ticket comment for David.'
};

const WRAPPERS = new Set(['command', 'builtin', 'exec', 'sudo', 'time', 'nohup', 'nice', 'xargs']);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash']);
// Commands that change a path whatever its position among the arguments.
const WORKFLOW_WRITERS = new Set(['tee', 'mv', 'rm', 'truncate', 'touch']);
// Commands that write only their last argument.
const WORKFLOW_COPIERS = new Set(['cp', 'ln', 'install']);
// Words that start a command without being one: shell keywords and wrappers' flags.
const KEYWORDS = new Set(['!', 'if', 'then', 'do', 'else', 'elif', 'while', 'until', 'time']);
// Wrapper flags that take the next word as their value.
const FLAG_VALUES = new Set(['-u', '-C', '-n', '-P', '-I', '-L', '-S', '-s', '-d', '-k']);
// A segment starting with one of these only names a path or key as text.
const TEXT_ONLY = new Set(['git', 'echo', 'printf']);

/** Splits a shell command into simple commands, each a list of words. */
function parse(command: string, depth = 0): Word[][] {
	const out: Word[][] = [];
	if (depth > 4) return out;
	let seg: Word[] = [];
	let text = '';
	let live = '';
	let inWord = false;
	const endWord = () => {
		if (inWord) seg.push({ text, live });
		text = '';
		live = '';
		inWord = false;
	};
	const endSeg = () => {
		endWord();
		if (seg.length) out.push(seg);
		seg = [];
	};
	const pendingHeredocs: string[] = [];
	const n = command.length;
	let i = 0;
	while (i < n) {
		const c = command[i];
		if (c === '\\' && i + 1 < n && ' \t"\'$`\\;|&()<>'.includes(command[i + 1] ?? 'x')) {
			inWord = true;
			text += command[i + 1];
			live += command[i + 1];
			i += 2;
		} else if (c === "'") {
			const end = command.indexOf("'", i + 1);
			const stop = end < 0 ? n : end;
			inWord = true;
			text += command.slice(i + 1, stop);
			i = stop + 1;
		} else if (c === '"') {
			inWord = true;
			i++;
			while (i < n && command[i] !== '"') {
				if (command[i] === '\\' && i + 1 < n) {
					text += command[i + 1];
					live += command[i + 1];
					i += 2;
				} else if (command[i] === '`') {
					const end = command.indexOf('`', i + 1);
					const stop = end < 0 ? n : end;
					out.push(...parse(command.slice(i + 1, stop), depth + 1).filter(Boolean));
					i = stop + 1;
				} else if (command[i] === '$' && command[i + 1] === '(') {
					const stop = matchParen(command, i + 1);
					out.push(...parse(command.slice(i + 2, stop), depth + 1));
					i = stop + 1;
				} else {
					text += command[i];
					live += command[i];
					i++;
				}
			}
			i++;
		} else if (c === '`') {
			const end = command.indexOf('`', i + 1);
			const stop = end < 0 ? n : end;
			out.push(...parse(command.slice(i + 1, stop), depth + 1));
			i = stop + 1;
		} else if (c === '$' && command[i + 1] === '(') {
			const stop = matchParen(command, i + 1);
			out.push(...parse(command.slice(i + 2, stop), depth + 1));
			i = stop + 1;
		} else if (c === '<' && command[i + 1] === '<' && command[i + 2] !== '<') {
			// Heredoc: its body is text, never a command.
			endWord();
			let j = i + 2;
			if (command[j] === '-') j++;
			while (command[j] === ' ') j++;
			const m = /^(['"]?)([A-Za-z_][\w-]*)\1/.exec(command.slice(j));
			if (m) {
				pendingHeredocs.push(m[2] ?? '');
				i = j + m[0].length;
			} else i = j;
		} else if (c === '\n') {
			endSeg();
			i++;
			const tag = pendingHeredocs.shift();
			if (tag !== undefined) {
				const re = new RegExp(`^[ \\t]*${tag}[ \\t]*$`, 'm');
				const rest = command.slice(i);
				const m = re.exec(rest);
				i = m ? i + m.index + m[0].length : n;
			}
		} else if (
			c === ';' ||
			c === '|' ||
			c === '&' ||
			c === '(' ||
			c === ')' ||
			c === '{' ||
			c === '}'
		) {
			if (c === '&' && (command[i - 1] === '>' || command[i + 1] === '>')) {
				text += c;
				live += c;
				inWord = true;
			} else if ((c === '{' || c === '}') && inWord) {
				text += c;
				live += c;
			} else endSeg();
			i++;
		} else if (c === ' ' || c === '\t' || c === '\r') {
			endWord();
			i++;
		} else {
			inWord = true;
			text += c;
			live += c;
			i++;
		}
	}
	endSeg();
	return out;
}

function matchParen(s: string, open: number): number {
	let depth = 0;
	for (let i = open; i < s.length; i++) {
		if (s[i] === '(') depth++;
		else if (s[i] === ')' && --depth === 0) return i;
	}
	return s.length;
}

const base = (word: string): string =>
	(word.split(/[\\/]/).pop() ?? '').toLowerCase().replace(/\.(exe|cmd|bat)$/, '');

/** Drops leading `VAR=value` words and wrappers such as `command` or `sudo`. */
function head(words: Word[]): Word[] {
	let k = 0;
	const at = (i: number) => words[i]?.text ?? '';
	while (k < words.length) {
		const w = at(k);
		const name = base(w);
		if (/^[A-Za-z_]\w*=/.test(w) || KEYWORDS.has(w)) k++;
		else if ((WRAPPERS.has(name) || name === 'env' || name === 'timeout') && k + 1 < words.length) {
			k++;
			while (k < words.length && at(k).startsWith('-')) k += FLAG_VALUES.has(at(k)) ? 2 : 1;
			if (name === 'timeout' && /^\d+(\.\d+)?[smhd]?$/.test(at(k))) k++;
		} else break;
	}
	return words.slice(k);
}

const WORKFLOWS = /\.github[\\/]workflows/;

/** True when the command changes `.github/workflows/`; reading it is fine. */
function writesWorkflows(cmd: string, words: Word[], args: string[]): boolean {
	// Output redirection, attached (`x>f`) or apart (`> f`); `2>&1` names no file.
	for (let i = 0; i < words.length; i++) {
		const m = /\d*>>?(.*)$/.exec(words[i]?.text ?? '');
		if (!m) continue;
		const target = m[1] || words[i + 1]?.text || '';
		if (WORKFLOWS.test(target)) return true;
	}
	if (!args.some((a) => WORKFLOWS.test(a))) return false;
	if (WORKFLOW_WRITERS.has(cmd)) return true;
	if (WORKFLOW_COPIERS.has(cmd)) return WORKFLOWS.test(args[args.length - 1] ?? '');
	if (cmd === 'sed' || cmd === 'perl') return args.some((a) => /^-[a-zA-Z]*i|^--in-place/.test(a));
	if (cmd === 'dd') return args.some((a) => /^of=/.test(a) && WORKFLOWS.test(a));
	return false;
}

/** The refusal message for a shell command, or null when it may run. */
export function check(command: string, depth = 0): string | null {
	for (const seg of parse(command)) {
		const words = head(seg);
		if (!words.length) continue;
		const cmd = base(words[0]?.text ?? '');
		const args = words.slice(1).map((w) => w.text);

		if (cmd === 'gh') return REFUSE.gh;

		if (SHELLS.has(cmd) && depth < 3) {
			const at = args.indexOf('-c');
			if (at >= 0 && args[at + 1] !== undefined) {
				const inner = check(args[at + 1] ?? '', depth + 1);
				if (inner) return inner;
			}
		}

		if (words.some((w) => /\$\{?ROBOTECH_APP_PEM\b/.test(w.live))) return REFUSE.pem;
		if (cmd === 'printenv' && (!args.length || args.some((a) => /ROBOTECH_APP_PEM/.test(a))))
			return REFUSE.pem;
		if (cmd === 'env' && seg.length === 1) return REFUSE.pem;
		if (words.some((w) => /\/proc\/[^/\s]+\/environ/.test(w.text))) return REFUSE.pem;

		if (!TEXT_ONLY.has(cmd) && words.some((w) => /\.robotech-runner|app\.pem/i.test(w.text)))
			return REFUSE.runner;

		const isServer =
			cmd === 'vite' ||
			args.slice(0, 4).some((a) => base(a) === 'vite') ||
			(['npm', 'pnpm', 'yarn'].includes(cmd) &&
				args.slice(0, 3).some((a) => a === 'dev' || a === 'preview'));
		if (isServer && args.some((a) => /^--port(=|$)/.test(a))) return REFUSE.port;

		if (writesWorkflows(cmd, words, args)) return REFUSE.workflows;
	}
	return null;
}

function main(): void {
	if (process.env.ROBOTECH_GUARD === 'off') return;
	try {
		const raw = readFileSync(0, 'utf8');
		const input = JSON.parse(raw) as { tool_name?: string; tool_input?: { command?: unknown } };
		const command = input.tool_input?.command;
		if (input.tool_name !== 'Bash' || typeof command !== 'string') return;
		const refusal = check(command);
		if (refusal) {
			process.stderr.write(`Blocked by tools/autonomy/guard.ts: ${refusal}\n`);
			process.exitCode = 2;
		}
	} catch {
		// Never block work because the guard itself failed.
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
