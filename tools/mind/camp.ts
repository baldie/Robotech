/**
 * The camping table (#697): how the learned Regult and the rules intruder
 * spread themselves over the city with the player absent, the issue's cities
 * and five simulated minutes. `npx tsx tools/mind/camp.ts [--weights <json>] [--minutes 5] [--cities 7,3,11]`
 */
import { readFileSync } from 'node:fs';
import { camp } from '../../src/core/mind/camp.checks';
import { netFromFile, type NetFile } from '../../src/core/mind/net';

const flags = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2)
	flags.set(process.argv[i]!.replace(/^--/, ''), process.argv[i + 1] ?? '');
const WEIGHTS = flags.get('weights') ?? 'src/core/mind/regult-mind.json';
const MINUTES = Number(flags.get('minutes') ?? 5);
const CITIES = (flags.get('cities') ?? '7,3,11').split(',').map(Number);
const RULES = flags.get('rules') !== 'off';
const LEARNED = flags.get('learned') !== 'off';

const net = netFromFile(JSON.parse(readFileSync(WEIGHTS, 'utf8')) as NetFile);
const row = (who: string, city: number, c: ReturnType<typeof camp>) =>
	`| ${who} | ${city} | ${(c.travelled / 1000).toFixed(1)} km | ${c.cells} | ${c.widestBox.map((v) => Math.round(v)).join(' x ')} m (median ${Math.round(Math.sqrt(c.medianBoxArea))} m sq) | ${(c.dwellMs / 1000).toFixed(0)} s | ${Math.round(c.reach)} m | ${c.rounds} | ${Math.round(c.mindShare * 100)}% |`;
console.log(
	'| mind | city | ground covered | 150 m cells | widest per-minute box | longest inside 60 m | ended from start | rounds | mind drove |'
);
console.log('|---|---|---|---|---|---|---|---|---|');
for (const city of CITIES) {
	if (LEARNED) console.log(row('learned', city, camp(city, MINUTES, net)));
	if (RULES) console.log(row('rules', city, camp(city, MINUTES, null)));
}
