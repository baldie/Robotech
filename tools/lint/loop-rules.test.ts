import { RuleTester, type Rule } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, it } from 'vitest';

import loopRules from './loop-rules.mjs';

// The binding loop rules (#1434): each fires on a bad sample and stays quiet on a good one.
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
	languageOptions: {
		parser: tseslint.parser,
		ecmaVersion: 2022,
		sourceType: 'module',
		globals: {
			window: 'readonly',
			performance: 'readonly',
			navigator: 'readonly',
			requestAnimationFrame: 'readonly'
		}
	}
});

const rule = (name: string) =>
	(loopRules as { rules: Record<string, Rule.RuleModule> }).rules[name]!;

tester.run('no-wall-clock', rule('no-wall-clock'), {
	valid: [
		'const roll = seeded(run.seed)();',
		'const t = run.clock + dt;',
		// A local that happens to share a global's name is not the global.
		'function f(Math: { random(): number }) { return Math.random(); }',
		'function g(now: () => number) { return now(); }',
		'const d = new Date(0);'
	],
	invalid: [
		{ code: 'const r = Math.random();', errors: [{ messageId: 'banned' }] },
		{
			code: 'function pick(fresh = Math.random) { return fresh(); }',
			errors: [{ messageId: 'banned' }]
		},
		{ code: 'const t = performance.now();', errors: [{ messageId: 'banned' }] },
		{ code: 'const t = Date.now();', errors: [{ messageId: 'banned' }] },
		{ code: 'const t = window.performance.now();', errors: [{ messageId: 'banned' }] },
		{ code: 'requestAnimationFrame(() => {});', errors: [{ messageId: 'banned' }] },
		{ code: 'globalThis.requestAnimationFrame(() => {});', errors: [{ messageId: 'banned' }] }
	]
});

tester.run('kill-switch-tag', rule('kill-switch-tag'), {
	valid: [
		// Tagged in the JSDoc above the picker.
		`/** \`?scorch=off\` lays no marks. A \`view\` switch. */
		export function pickScorch(search: string): boolean {
			return new URLSearchParams(search).get('scorch') !== 'off';
		}`,
		// Tagged in a line comment above an arrow picker.
		`// \`?raids=off\`: the waves as before. \`sim\`: it changes who comes.
		export const pickRaids = (search: string) => {
			const raw = new URLSearchParams(search).get('raids');
			return !(raw === 'off' || raw === '0');
		};`,
		// Tagged above the statement inside the function.
		`function make(params: URLSearchParams) {
			// \`view\`: only the readout.
			const shown = params.get('fps') !== 'off';
			return shown;
		}`,
		// Compares with 'off' but reads no URL word: not a picker.
		`function lit(mode: string) { return mode === 'off' ? 0 : 1; }`,
		// Top-level code comparing a value read elsewhere is not judged.
		`const params = new URLSearchParams(location.search);
		const mode = pick(params);
		const lamps = mode === 'off';`
	],
	invalid: [
		{
			code: `/** \`?scorch=off\` lays no marks. */
			export function pickScorch(search: string): boolean {
				return new URLSearchParams(search).get('scorch') !== 'off';
			}`,
			errors: [{ messageId: 'untagged' }]
		},
		{
			// Reported once per picker, however many comparisons it makes.
			code: `export function pickDisc(search: string): boolean {
				const params = new URLSearchParams(search);
				return !(params.get('dischud') === 'off' || params.get('tapehud') === 'off');
			}`,
			errors: [{ messageId: 'untagged' }]
		},
		{
			// The tag must be backticked: the bare word in prose does not count.
			code: `// Off for the view.
			const off = new URLSearchParams(location.search).get('glass') === 'off';`,
			errors: [{ messageId: 'untagged' }]
		}
	]
});

tester.run('no-run-writes', rule('no-run-writes'), {
	valid: [
		'let run = begin(); run = stepRun(run, input).run;',
		'const hull = run.pilot.hull;',
		'mesh.position.x = run.pilot.x;',
		// A property named run on something else, set whole, is not a write into run.
		'handoff.run = next;',
		'hud.shown = run.foes.length;'
	],
	invalid: [
		{ code: 'run.pilot.hull = 0;', errors: [{ messageId: 'write' }] },
		{ code: 'run.clock += 16;', errors: [{ messageId: 'write' }] },
		{ code: 'step.run.score++;', errors: [{ messageId: 'write' }] },
		{ code: 'delete run.foes[id];', errors: [{ messageId: 'write' }] },
		{ code: "run!.pilot['hull'] = 1;", errors: [{ messageId: 'write' }] }
	]
});

tester.run('input-through-presses', rule('input-through-presses'), {
	valid: [
		"window.addEventListener('pointerdown', onDown);",
		"canvas.addEventListener('click', launch);",
		'const input = sampleInput(device, PRESSES);',
		// A type held in a list is not linted (the audio unlocks do this).
		"for (const type of ['click', 'keydown']) window.addEventListener(type, unlock);"
	],
	invalid: [
		{
			code: "window.addEventListener('keydown', (e) => fire(e));",
			errors: [{ messageId: 'listener' }]
		},
		{ code: "document.addEventListener('keyup', up, true);", errors: [{ messageId: 'listener' }] },
		{ code: 'window.onkeydown = (e) => fire(e);', errors: [{ messageId: 'listener' }] },
		{ code: 'const pads = navigator.getGamepads?.() ?? [];', errors: [{ messageId: 'gamepads' }] },
		{ code: 'const pads = window.navigator.getGamepads();', errors: [{ messageId: 'gamepads' }] }
	]
});
