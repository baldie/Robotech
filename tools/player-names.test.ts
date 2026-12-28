import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { OLD_NAMES } from '../src/core/build/newNames';

/**
 * A player never reads Veritech, Minmei, Miss Macross, a bare SDF-1 (#3479) or
 * Macross City (#3492; Decision 0025): jet fighter, idol, Miss Idol, Star Defense
 * Fortress 1 (SDF-1) and City Section 2 stand in their place. This reads what a player can: the page, every
 * string the game holds, and CREDITS.md. Code names, ids, file names, console
 * messages and comments keep the old names.
 */
const repo = resolve(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(repo, path), 'utf-8');

/** The billboard's posters letter the name on two lines, so a lone MACROSS is the old name too. */
const isOld = (text: string) => OLD_NAMES.test(text) || /^\s*macross\s*$/i.test(text);

/** An id, URL word, path or file name: no spaces, and no capital first. */
const isId = (text: string) => /^[a-z0-9.][\w./#?=-]*$/.test(text);

/** Strings no player reads, by file: each says what it is. */
const UNSEEN: Readonly<Record<string, readonly string[]>> = {
	// Mesh, material and test-report names.
	'src/render/city/billboardView.ts': [
		'Miss Macross billboard ',
		'Miss Macross billboard',
		'Miss Macross board',
		'Miss Macross poster'
	],
	// Reasons in lists the tests read.
	'src/core/net/mp/view.ts': [
		'the Veritech left parked (#1737), at the precision the wire packs it to (#1758): a millimetre, a ten-thousandth'
	],
	'src/core/world/contact.ts': ['one Veritech, in one form at a time']
};

/** Whether a string is part of a console call's own arguments, a template or `a ? b : c` included. */
const consoleCall = (node: ts.Node): boolean => {
	let at = node.parent;
	while (
		ts.isTemplateExpression(at) ||
		ts.isTemplateSpan(at) ||
		ts.isConditionalExpression(at) ||
		ts.isBinaryExpression(at) ||
		ts.isParenthesizedExpression(at)
	)
		at = at.parent;
	return (
		ts.isCallExpression(at) &&
		ts.isPropertyAccessExpression(at.expression) &&
		at.expression.expression.getText() === 'console'
	);
};

/** The old names in one source's strings that a player could read. */
function oldNamesIn(path: string, source: string): string[] {
	const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
	const found: string[] = [];
	const visit = (node: ts.Node) => {
		if (
			(ts.isStringLiteralLike(node) ||
				ts.isTemplateHead(node) ||
				ts.isTemplateMiddleOrTemplateTail(node)) &&
			isOld(node.text) &&
			!isId(node.text) &&
			!consoleCall(node) &&
			!UNSEEN[path]?.includes(node.text)
		)
			found.push(`${path}: ${node.text}`);
		ts.forEachChild(node, visit);
	};
	visit(file);
	return found;
}

const sources = (readdirSync(join(repo, 'src'), { recursive: true }) as string[])
	.map((f) => relative(repo, join(repo, 'src', f)).replaceAll('\\', '/'))
	.filter((f) => /\.(ts|css)$/.test(f) && !/\.(test|checks|pins|d)\.ts$/.test(f))
	// The list of the old names itself.
	.filter((f) => f !== 'src/core/build/newNames.ts');

/** CREDITS.md without what a licence asks for: attribution lines, titles, links, file names and the ownership note. */
const ourCredits = (text: string) =>
	text
		.replace(/^## A note on the underlying designs$[\s\S]*?(?=^## )/m, '')
		.split('\n')
		.filter((line) => !line.startsWith('>'))
		.join('\n')
		.replace(/`[^`]*`/g, '')
		.replace(/"[^"]*"/g, '')
		.replace(/https?:\/\/\S+/g, '');

describe("David's names, wherever a player reads (#3479)", () => {
	it('on the page and the card a shared link shows', () => {
		const page = read('index.html')
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/^\s*\/\/.*$/gm, '');
		expect(page.split('\n').filter(isOld)).toEqual([]);
	});

	it('in every string of the game', () => {
		const found = sources.flatMap((path) => {
			const text = read(path);
			// CSS shows text only through `content`; parse only the sources with a name in them.
			if (path.endsWith('.css'))
				return [...text.matchAll(/content:\s*(['"])(.*?)\1/g)]
					.filter((m) => isOld(m[2]!))
					.map((m) => `${path}: ${m[2]}`);
			return OLD_NAMES.test(text) || /macross/i.test(text) ? oldNamesIn(path, text) : [];
		});
		expect(found).toEqual([]);
	});

	it('on the disc’s label, painted into its model', () => {
		expect(read('tools/assets/tape.ts')).toMatch(/>IDOL<\/text>/);
	});

	it('in our own words in the credits; licences keep the published names', () => {
		expect(ourCredits(read('CREDITS.md')).split('\n').filter(isOld)).toEqual([]);
	});

	it('sees a name put back, and leaves ids, console messages and comments alone', () => {
		const back = `
			// The Veritech
			say('Get in the Veritech'); say(\`\${n} Minmei discs\`); ink('MACROSS'); say('SDF-1');
			load('veritech'); play('sdf1_alarm'); console.warn("Minmei's cassette did not load");
			console.info(\`\${aboard ? 'Macross City' : 'Earth'}: \${n} smokes\`); say(\`Macross City, \${n}\`);
			say('Star Defense Fortress 1 (SDF-1)'); say('City Section 2'); say('Protoculture');`;
		expect(oldNamesIn('x.ts', back)).toEqual([
			'x.ts: Get in the Veritech',
			'x.ts:  Minmei discs',
			'x.ts: MACROSS',
			'x.ts: SDF-1',
			'x.ts: Macross City, '
		]);
		expect(
			ourCredits('### Veritech\n> Veritech by A\n"SDF-1 Macross"').split('\n').filter(isOld)
		).toEqual(['### Veritech']);
	});
});
