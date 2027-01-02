Error.stackTraceLimit = 40;
import { it } from 'vitest';
import { citySim } from '../city/simCity';
import { officePlanned } from '../city/office';
import { shopFitPlanned } from '../city/shopFit';
import { createArmour } from './armour';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/stepWorld.checks';
import { stepRun, type Run } from '../run';
import { scoutAt } from '../earth/scout';
import { townOf } from '../earth/scout.checks';
const MISSILES = hands({ missile: () => true }), STILL = hands();
it('salvos', async () => {
	const out: string[] = []; let total = 0, hit = 0, launched = 0, stalls = 0, planMs = 0; const steps: number[] = [];
	for (const seed of (process.env.SEEDS ?? '5,11,7,3').split(',').map(Number)) {
		const SEARCH = `?biome=earth&cityseed=${seed}&saddlegun=off`;
		const data = cityRulesData(SEARCH, { seed, lowPower: false, arrival: false });
		const sim = citySim(SEARCH, seed, { lowPower: false, graze: data.graze });
		const { world } = townOf(seed, '&saddlegun=off');
		for (const x of [-60, -40, -15, 10, 35]) for (const h of [Math.PI / 2, -Math.PI / 2]) for (const far of [25, 60]) {
			const rules = buildCityRules(data, code, { sim });
			const s0 = startRun(rules, { from: 'deck', speed: 0, stages: [] });
			const left = s0.cars![0]!;
			const on = stepRun(placePilot(s0, rules, { x: left.x, y: 0, z: left.z - 0.9 }, 0), use, rules).run;
			if (!on.drive) continue;
			const dir = Math.sign(Math.sin(h));
			let run: Run = { ...on, drive: { ...on.drive, x, z: 0, heading: h, vx: 0, vz: 0, armour: { ...createArmour(), up: true, k: 1 } as any }, foot: { ...on.foot!, yaw: h, facing: h, pitch: 0 },
				scouts: [0, 1, 2, 3].map((k) => ({ ...scoutAt(world, { x: x + dir * (far + 3 * k), z: k * 5 - 8 }, -h), id: k + 1 })) } as Run;
			const before = new Set<string>();
			const list = () => { const o: string[] = []; for (const id of rules.foot!.world.interiors.held?.() ?? []) o.push(String(id)); return o; };
			const ids = world ? sim : sim; void ids;
			let worst = 0, n = 0, hits = 0;
			for (let t = 0; t < 130; t++) { const a = performance.now(); const st = stepRun(run, t < 2 ? MISSILES : STILL, rules); const ms = performance.now() - a; worst = Math.max(worst, ms); steps.push(ms); run = st.run;
				for (const m of [st.missiles]) if (m) { n += m.launched ?? 0; hits += (m as any).bursts?.filter((b: any) => b.onTarget || b.foe !== undefined).length ?? 0; } }
			const planned: string[] = [];
			rules.foot!.world.layout.buildings.forEach((_, id) => { const i = rules.foot!.world.interiors.peek(id); i?.floors.forEach((_f, k) => { if (officePlanned(i, k) || shopFitPlanned(i, k)) planned.push(`${id}:${k}`); }); });
			void before; void list; total++; hit += hits; launched += n; if (planned.length) stalls++;
			const slots = run.drive?.armour?.missiles;
			out.push(`s${seed} x${x} h${h.toFixed(1)} far${far} launched ${slots?.launched} hits ${slots?.hits} up ${run.scouts!.filter((s) => s.health.now > 0).length} worst ${worst.toFixed(1)} planned ${planned.join(' ')}`);
			planMs = Math.max(planMs, worst); hit += slots?.hits ?? 0; launched += slots?.launched ?? 0;
		}
	}
	steps.sort((a, b) => a - b);
	(await import('node:fs')).writeFileSync(process.env.OUT!, ((globalThis as any).__why ?? []).map((w: string) => 'WHY ' + w).join('\n') + '\n' + out.join('\n') + `\nTOTAL salvos ${total} launched ${launched} hits ${hit} salvos that plan a floor ${stalls} step p99 ${steps[Math.floor(steps.length * .99)]!.toFixed(2)} max ${planMs.toFixed(1)}`);
}, 300000);
