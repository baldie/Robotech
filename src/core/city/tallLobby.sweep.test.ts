import { describe } from 'vitest';
import { macrossCity } from './levels';
import { isHighRise } from './tallLobby';
import { tallLobbyChecks } from './tallLobby.checks';

// Every high-rise of several cities (#1095, #472): the exhaustive sweep behind
// tallLobby.test.ts's sample. Slow, so not in ci:fast; `npm test`, `npm run ci`
// and CI's `ci` job run it. interior.sweep and deadEnds.sweep walk every
// building's inside, these lobbies included (#1065).
for (const seed of [1, 2, 3, 7]) {
	const city = macrossCity(seed);
	describe(`every high-rise of city ${seed} has a tall lobby (#1095)`, () => {
		tallLobbyChecks({
			city,
			inside: city.buildings.flatMap((b, id) => (isHighRise(b) ? [id] : []))
		});
	});
}
