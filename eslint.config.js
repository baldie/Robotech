import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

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
	}
);
