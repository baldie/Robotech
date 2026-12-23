import { describe, expect, it } from 'vitest';
import { pageContext, type CrashWindow } from './catcher';
import { describeCrash, reportUrl } from './crashLog';

const win = (desync?: string): CrashWindow => ({
	location: { origin: 'https://robotech.example' },
	navigator: { userAgent: 'TestAgent/1.0' },
	innerWidth: 390,
	innerHeight: 844,
	document: { body: { dataset: desync === undefined ? {} : { desync } } },
	addEventListener: () => {}
});
const said = (desync?: string) =>
	new URL(reportUrl(describeCrash(new Error('x'), pageContext(win(desync))))).searchParams.get(
		'body'
	)!;

describe('a crash says how far prediction and server had been apart (#2432)', () => {
	it('on a page that predicts, and nothing on one that does not', () => {
		expect(said('desync 3 · worst 2.1 cm, 4.2 mrad')).toContain(
			'**Desync:** desync 3 · worst 2.1 cm, 4.2 mrad'
		);
		expect(said()).not.toContain('Desync');
	});
});
