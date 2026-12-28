// The green Royal Command Battloid about a town with somebody hidden and silent in it (#3432): shared by its test and its sweep.
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';
import { beside } from './houseHarm';
import { enforcerAt } from './enforcer';
import { ROYAL, royalAt } from './royal';
import { soldierAt } from './soldier';
import { scoutAt } from './scout';
import { dataOf, townOf } from './scout.checks';

const OPEN = '&saddlegun=off';
/** It and eight Scouts, and with `giants` an Enforcer and a Soldier, in town `seed` for `seconds`, the pilot far off on the sand, still, and seen by nobody: the houses it set about, those that fell, how often it called, how often an Enforcer lit its guns, and whether anybody saw them. */
export function quiet(seed: number, seconds: number, giants = false) {
	const { sim, world } = townOf(seed, OPEN);
	const rules = buildCityRules(dataOf(seed, `${OPEN}&bigger=waves`), code, { sim });
	const start = startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 });
	const crowd = Array.from({ length: 8 }, (_, k) =>
		scoutAt(world, { x: (k - 4) * 9, z: k % 2 ? 3 : -3 }, k, k + 1)
	);
	let run: Run = {
		...placePilot(start, rules, { x: -480, y: 0, z: -330 }, 0),
		scouts: [
			...crowd,
			royalAt(world, { x: 0, z: 10 }, 0, 50, 20, 'green'),
			...(giants
				? [enforcerAt(world, { x: 0, z: 0 }, 0, 51), soldierAt(world, { x: 20, z: 0 }, 0, 52)]
				: [])
		]
	};
	const razed = new Set<number>();
	let sent = 0;
	let lit = 0;
	let seen = false;
	for (let t = 0; t < seconds * 60; t++) {
		const step = stepRun(run, hands(), rules);
		const lights = (r: Run) => r.scouts!.some((s) => s.enforcer?.phase === 'lights');
		if (!lights(run) && lights(step.run)) lit++;
		run = step.run;
		sent += step.scouts?.calls?.length ?? 0;
		seen ||= run.scouts!.some((s) => s.alert.sees);
		for (const s of run.scouts!) if (s.royal?.razes) razed.add(s.royal.razes.house);
	}
	const fallen = sim.layout.buildings.flatMap((_, id) => (rules.ruins!.fallen(id) ? [id] : []));
	return { razed: [...razed], fallen, sent, lit, seen };
}

/** It sets about house `id` of town `seed`, having lost somebody at the side of it that `turn` points to, till it falls or `seconds` are up: how many of its shots struck that house, and how many another. */
export function besieges(seed: number, id: number, turn: number, seconds: number) {
	const { sim, world } = townOf(seed, OPEN);
	const rules = buildCityRules(dataOf(seed, `${OPEN}&bigger=waves`), code, { sim });
	const start = startRun(rules, { from: 'deck', speed: 0, stages: [], draw: 3 });
	const lots = sim.layout.buildings.map((b) => b.lot);
	const { x0, x1, z0, z1 } = lots[id]!;
	const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
	const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
	const out = Math.min(
		(x1 - x0) / 2 / Math.max(1e-6, Math.abs(dx)),
		(z1 - z0) / 2 / Math.max(1e-6, Math.abs(dz))
	);
	const saw = { x: x + dx * (out + 2), y: 0, z: z + dz * (out + 2) };
	const far = out + ROYAL.razes.off;
	const s = royalAt(world, { x: x + dx * far, z: z + dz * far }, turn + Math.PI, 50, 6, 'green');
	const alert = { ...s.alert, state: 'spotted' as const, at: saw, seeMs: 900 };
	let run: Run = {
		...placePilot(start, rules, { x: -480, y: 0, z: -330 }, 0),
		scouts: [{ ...s, alert, royal: { ...s.royal!, saw } }]
	};
	let [on, other] = [0, 0];
	for (let t = 0; t < seconds * 60 && !rules.ruins!.fallen(id); t++) {
		const step = stepRun(run, hands(), rules);
		run = step.run;
		for (const { who, at } of step.invidHits ?? []) {
			if (who !== 'royalCommand') continue;
			if (beside(lots[id]!, at, 0.7)) on++;
			else if (lots.some((lot) => beside(lot, at, 0.7))) {
				other++;
			}
		}
	}
	return { on, other };
}
