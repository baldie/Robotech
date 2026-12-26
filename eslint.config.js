import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

import loopRules from './tools/lint/loop-rules.mjs';

export default tseslint.config(
	{
		// The two generated directories under public/, named individually for
		// the same reason .prettierignore names them individually: a blanket
		// `public` would also cover anything hand-written that lands there later,
		// and this repo has already been bitten once by a tool reaching further
		// than intended. Everything listed is committed on purpose — the asset
		// pipeline's glTF (Decisions/0006) and third-party decoder builds — and
		// linting a bundler's output says nothing about this repo.
		ignores: [
			'dist',
			'dist-relay',
			'test-results',
			'node_modules',
			'.vercel',
			'public/assets',
			'public/decoders',
			// Git-ignored private sources and their scratch (assets/private.md): never committed.
			'assets/private'
		]
	},
	js.configs.recommended,
	...tseslint.configs.recommended,
	{
		languageOptions: {
			globals: { ...globals.browser }
		}
	},
	{
		// The core is engine-free on purpose. Keeping Babylon out of it is what
		// makes the game logic testable in plain node and reusable by anything
		// that is not the renderer. See Decisions/0002-engine-free-core.md.
		files: ['src/core/**/*.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: ['@babylonjs/*', 'babylonjs'],
							message: 'src/core must stay engine-free. Put rendering code in src/render instead.'
						}
					]
				}
			]
		}
	},
	// The binding loop rules (#1434; CLAUDE.md, "Loop features: state in core,
	// render only reads"). Each rule's comment in tools/lint/loop-rules.mjs says
	// what it catches and what it does not; loop-rules.test.ts shows each one
	// firing. Tests are left out: they time code and stand in for the renderer.
	// An old break that cannot be fixed without changing behaviour is allowed
	// where it stands with `eslint-disable-next-line robotech/<rule> -- <reason>`.
	{
		files: ['src/**/*.ts'],
		ignores: ['**/*.test.ts'],
		plugins: { robotech: loopRules },
		rules: {
			// Every `?x=off` picker says whether it is a `sim` or a `view` switch.
			'robotech/kill-switch-tag': 'error',
			// Keyboard and pad input reach the sim only as the input record.
			'robotech/input-through-presses': 'error'
		}
	},
	{
		// The input module itself: it is what reads the keys and the pads.
		files: [
			'src/render/devices/flightInput.ts',
			'src/render/devices/gamepads.ts',
			'src/core/input/**/*.ts'
		],
		rules: { 'robotech/input-through-presses': 'off' }
	},
	{
		// Core is stepped on the fixed tick, timed by the sim clock, drawn from seeded().
		files: ['src/core/**/*.ts'],
		ignores: ['**/*.test.ts'],
		rules: { 'robotech/no-wall-clock': 'error' }
	},
	{
		// Render only reads: sound, VFX, HUD and main.ts never write into `run`.
		files: ['src/render/**/*.ts', 'src/ui/**/*.ts', 'src/main.ts'],
		ignores: ['**/*.test.ts'],
		rules: { 'robotech/no-run-writes': 'error' }
	}
);
