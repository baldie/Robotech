/**
 * Headless captures of the learned Regult (#627): plays one sim episode
 * (tools/mind/sim.ts) with the committed mind, or `--weights <json>`, and
 * draws it from above, following the pod: an animated GIF and a contact
 * sheet of stills, for David to judge by eye.
 *
 *   npx tsx tools/mind/capture.ts --quarry pilot --seed 3 --city 2 --out <dir>
 *
 * The drawing: buildings grey by height, cars as small squares, trees green,
 * Miss Macross's billboard magenta. The pod is the white disc; its legs'
 * heading the short black line, its eyes the seven sector rays coloured by
 * what each sees. The pilot is blue, the Veritech cyan, car alarms orange
 * rings, a round that strikes a red flash.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { macrossCity } from '../../src/core/city/levels';
import { netFromFile, type NetFile } from '../../src/core/mind/net';
import { feetOf, headingOf, REGULT } from '../../src/core/mind/regult';
import { mindWorld, type Category } from '../../src/core/mind/world';
import { runEpisode, type Frame, type QuarryKind } from './sim';

const flags = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2)
	flags.set(process.argv[i]!.replace(/^--/, ''), process.argv[i + 1] ?? '');
const QUARRY = (flags.get('quarry') ?? 'pilot') as QuarryKind;
const SEED = Number(flags.get('seed') ?? 1);
const CITY = Number(flags.get('city') ?? 1);
const OUT = flags.get('out') ?? 'test-results/mind';
const WEIGHTS = flags.get('weights') ?? 'src/core/mind/regult-mind.json';
/** Every this many decisions a frame (a decision is 0.1 s). */
const EVERY = Number(flags.get('every') ?? 5);
const VIEW = Number(flags.get('view') ?? 700);
const PX = Number(flags.get('px') ?? 480);

const COLOUR: Record<Category, string> = {
	building: '#888',
	car: '#e8b84a',
	tree: '#3a3',
	billboard: '#e3c',
	pilot: '#38f',
	veritech: '#2dd'
};

const world = mindWorld(macrossCity(CITY));
const file = JSON.parse(readFileSync(WEIGHTS, 'utf8')) as NetFile;
const net = netFromFile(file);
const ep = runEpisode(net, world, { seed: SEED, quarry: QUARRY }, true);
const frames = ep.frames!;
console.log(
	JSON.stringify({ ...ep, frames: frames.length, quarry: QUARRY, seed: SEED, city: CITY }, null, 0)
);

function svg(f: Frame, trail: readonly Frame[]): string {
	const b = f.body;
	const cx = Math.max(world.bounds.x0 + VIEW / 2, Math.min(world.bounds.x1 - VIEW / 2, b.x));
	const cz = Math.max(world.bounds.z0 + VIEW / 2, Math.min(world.bounds.z1 - VIEW / 2, b.z));
	const k = PX / VIEW;
	// World x right, world z up the image.
	const X = (x: number) => (x - cx) * k + PX / 2;
	const Z = (z: number) => PX / 2 - (z - cz) * k;
	const parts: string[] = [`<rect width="${PX}" height="${PX}" fill="#1c1c22"/>`];
	const solids = [...world.solids].sort((a, c) => a.y1 - c.y1);
	for (const s of solids) {
		if (
			s.x1 < cx - VIEW / 2 ||
			s.x0 > cx + VIEW / 2 ||
			s.z1 < cz - VIEW / 2 ||
			s.z0 > cz + VIEW / 2
		)
			continue;
		const g = Math.round(60 + Math.min(1, s.y1 / 120) * 120);
		parts.push(
			`<rect x="${X(s.x0)}" y="${Z(s.z1)}" width="${(s.x1 - s.x0) * k}" height="${(s.z1 - s.z0) * k}" fill="rgb(${g},${g},${g + 8})" stroke="#111" stroke-width="0.5"/>`
		);
	}
	for (const t of world.things) {
		if (Math.abs(t.x - cx) > VIEW / 2 || Math.abs(t.z - cz) > VIEW / 2) continue;
		const r = Math.max(1.2, t.radius * k);
		parts.push(
			`<circle cx="${X(t.x)}" cy="${Z(t.z)}" r="${r}" fill="${COLOUR[t.category]}" opacity="0.8"/>`
		);
	}
	for (const a of f.alarms)
		parts.push(
			`<circle cx="${X(a.x)}" cy="${Z(a.z)}" r="${14}" fill="none" stroke="#f80" stroke-width="2"/>`
		);
	if (trail.length > 1)
		parts.push(
			`<polyline points="${trail.map((p) => `${X(p.body.x)},${Z(p.body.z)}`).join(' ')}" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="1.5"/>`
		);
	for (const r of f.look.rays) {
		const range = REGULT.sight + REGULT.sightPerMetre * Math.max(0, feetOf(b));
		const d = Math.min(r.distance, range);
		const colour = r.category ? COLOUR[r.category] : '#555';
		parts.push(
			`<line x1="${X(b.x)}" y1="${Z(b.z)}" x2="${X(b.x + Math.sin(r.angle) * d)}" y2="${Z(b.z + Math.cos(r.angle) * d)}" stroke="${colour}" stroke-width="${r.category === 'pilot' || r.category === 'veritech' ? 3 : 1}" opacity="0.8"/>`
		);
	}
	const q = f.quarry;
	parts.push(
		`<circle cx="${X(q.x)}" cy="${Z(q.z)}" r="${q.kind === 'veritech' ? 7 : 4}" fill="${COLOUR[q.kind === 'veritech' ? 'veritech' : 'pilot']}" stroke="#fff"/>`
	);
	if (f.struck)
		parts.push(
			`<circle cx="${X(q.x)}" cy="${Z(q.z)}" r="12" fill="none" stroke="#f22" stroke-width="3"/>`
		);
	const lift = feetOf(b);
	parts.push(
		`<circle cx="${X(b.x)}" cy="${Z(b.z)}" r="${6 + Math.min(10, lift / 6)}" fill="${f.hurt ? '#f66' : '#fff'}" stroke="#000"/>`
	);
	parts.push(
		`<line x1="${X(b.x)}" y1="${Z(b.z)}" x2="${X(b.x + Math.sin(b.yaw) * 22)}" y2="${Z(b.z + Math.cos(b.yaw) * 22)}" stroke="#000" stroke-width="3"/>`
	);
	const h = headingOf(b);
	if (f.fired)
		parts.push(
			`<line x1="${X(b.x)}" y1="${Z(b.z)}" x2="${X(b.x + Math.sin(h) * 120)}" y2="${Z(b.z + Math.cos(h) * 120)}" stroke="#f33" stroke-width="2" stroke-dasharray="6 4"/>`
		);
	const seen = f.look.saw ? ` sees ${f.look.saw.category}` : '';
	const heard = f.look.sound ? ` hears ${f.look.sound.kind}` : '';
	parts.push(
		`<text x="8" y="18" fill="#fff" font-family="monospace" font-size="13">t ${f.t.toFixed(1)}s  up ${lift.toFixed(0)}m  fuel ${b.fuel.toFixed(2)}  heat ${b.heat.toFixed(2)}${seen}${heard}</text>`
	);
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PX}">${parts.join('')}</svg>`;
}

async function main() {
	mkdirSync(OUT, { recursive: true });
	const name = `${QUARRY}-c${CITY}-s${SEED}`;
	const picked = frames.filter((_, i) => i % EVERY === 0);
	const pngs: Buffer[] = [];
	for (let i = 0; i < picked.length; i++) {
		const at = frames.indexOf(picked[i]!);
		const trail = frames.slice(Math.max(0, at - 300), at + 1);
		pngs.push(
			await sharp(Buffer.from(svg(picked[i]!, trail)))
				.png()
				.toBuffer()
		);
	}
	await sharp(pngs, { join: { animated: true } })
		.gif({ delay: 100, loop: 0, colours: 64 })
		.toFile(join(OUT, `${name}.gif`));
	// A contact sheet: twelve stills across the episode.
	const n = 12;
	const cols = 4;
	const tile = 300;
	const stills = await Promise.all(
		Array.from({ length: n }, (_, i) => pngs[Math.floor((i * (pngs.length - 1)) / (n - 1))]!).map(
			(p) => sharp(p).resize(tile, tile).png().toBuffer()
		)
	);
	await sharp({
		create: {
			width: cols * tile,
			height: Math.ceil(n / cols) * tile,
			channels: 3,
			background: '#000'
		}
	})
		.composite(
			stills.map((input, i) => ({
				input,
				left: (i % cols) * tile,
				top: Math.floor(i / cols) * tile
			}))
		)
		.png()
		.toFile(join(OUT, `${name}.png`));
	writeFileSync(
		join(OUT, `${name}.json`),
		JSON.stringify({ ...ep, frames: undefined }, null, '\t')
	);
	console.log(`wrote ${join(OUT, name)}.gif and .png`);
}

void main();
