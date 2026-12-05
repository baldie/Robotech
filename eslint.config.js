import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
	{ ignores: ['dist', 'node_modules', '.vercel'] },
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
