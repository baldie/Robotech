import { performance } from 'node:perf_hooks';
import { decide } from '../../src/core/guide/regultLab.ts';
import { validGen2 } from '../../src/core/guide/regultGen2.ts';
import candidate from '../../src/core/guide/regultGen2.candidate.json' with { type: 'json' };
import policy from '../../src/core/guide/regultPolicy.json' with { type: 'json' };

const point = { x: 2, y: 13, z: 12 };
const alarm = [{ at: point }];
const inputs = [
	{ state: 'unaware', at: null, sees: false },
	{ state: 'heard', at: point, sees: false },
	{ state: 'spotted', at: point, sees: true }
];
if (!validGen2(candidate)) throw new Error('Malformed Gen 2 table');
for (const [generation, gen2] of [
	['gen1', null],
	['gen2', candidate]
]) {
	const lab = { policy, alarms: () => alarm, ...(gen2 ? { gen2 } : {}) };
	let last;
	const times = [];
	let checksum = 0;
	for (let n = 0; n < 1010; n++) {
		const start = performance.now();
		for (let i = 0; i < 100; i++) {
			last = decide(lab, point, inputs[i % 3], i % 2 === 0, last, 16);
			checksum += last.mask;
		}
		if (n >= 10) times.push((performance.now() - start) / 100);
	}
	times.sort((a, b) => a - b);
	console.log(
		JSON.stringify({
			generation,
			batch: 100,
			medianMsPerCall: times[499],
			p95MsPerCall: times[949],
			checksum
		})
	);
}
