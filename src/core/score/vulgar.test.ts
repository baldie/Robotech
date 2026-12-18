import { describe, expect, it } from 'vitest';
import { isVulgar, nameRefusal } from './vulgar';
import { ALONE, ANYWHERE } from './vulgar.words';

describe('the vulgarity filter (#1589)', () => {
	it('refuses every word on its list, as it stands', () => {
		for (const w of [...ANYWHERE, ...ALONE]) expect(isVulgar(w), w).toBe(true);
	});

	it('sees through leetspeak, spacing, punctuation, accents, case and repeats', () => {
		for (const name of [
			'a$$',
			'f u c k',
			'f.u.c.k',
			'F_U_C_K',
			'fück',
			'sh1t',
			'5h!t',
			'FUUUCK',
			'Bad Ass',
			'c u n t',
			'xXfuckXx',
			'b1tch',
			'|\\/|otherfucker'.replace('|\\/|', 'm'),
			'Ace Sh1thead'
		]) {
			expect(isVulgar(name), name).toBe(true);
		}
	});

	it('lets pilots through, canon names and ordinary words that hold a short one inside', () => {
		for (const name of [
			'Roy Fokker',
			'Rick Hunter',
			'Max Sterling',
			'Miriya',
			'Lynn Minmei',
			'Skull Leader',
			'Cassie',
			'Hancock',
			'Peacock',
			'Therapist',
			'Raccoons',
			'Bassist',
			'Pass',
			'Grape',
			'Dickens',
			'Montenegro',
			'Twinkle',
			'Ace 69',
			'Pilot',
			'VF-1J'
		]) {
			expect(isVulgar(name), name).toBe(false);
		}
	});

	it('refuses with a reason, never rewriting: empty, too long, vulgar', () => {
		expect(nameRefusal('')).toBe('empty');
		expect(nameRefusal('   ')).toBe('empty');
		expect(nameRefusal('Seventeen chars!!')).toBe('long');
		expect(nameRefusal('Sixteen chars!!!')).toBeNull();
		expect(nameRefusal('a$$')).toBe('vulgar');
		expect(nameRefusal('Roy Fokker')).toBeNull();
	});
});

describe("the board name's length (#1589)", () => {
	it("is the multiplayer name's", async () => {
		const { NAME_MAX: MP } = await import('../net/mp/names');
		const { NAME_MAX } = await import('./vulgar');
		expect(NAME_MAX).toBe(MP);
	});
});
