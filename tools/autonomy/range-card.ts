// A decision-card image at several ranges (#207): rows of URL variants,
// columns of fixed shots, stepped on the fake clock like the visual check
// (tools/visual/capture.ts), so every cell is the same frame of the same pose.
//
//   npx tsx tools/autonomy/range-card.ts <out.png> <query>=<caption> [<query>=<caption> …]
//   e.g. range-card.ts panels.png "panels=old=Today" "panels=a=A Machined"
//
// The columns: the spawn view (`intro=0`), a close pass about 150 m off the
// Prometheus's flank (`at=close`), the deck shot after the launch press, and
// the close pass's detail at twice the size.
// RANGE_CARD_SHOTS=<dir> also keeps every full-size shot there.
// Serves ./dist on a free port, so run `npm run build` first.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp, { type OverlayOptions } from 'sharp';
import { CHROMIUM_ARGS } from '../release/boot-check.ts';
import { capture, type Shot } from '../visual/capture.ts';
import { serveDir } from '../visual/serve.ts';

const RANGES: { label: string; shot: Omit<Shot, 'query' | 'name' | 'about'>; query: string }[] = [
	{ label: 'Spawn', query: 'intro=0', shot: { frame: 30 } },
	{ label: 'Close pass, ~150 m', query: 'intro=0&at=close', shot: { frame: 30 } },
	{ label: 'Deck shot', query: '', shot: { frame: 60, steps: [{ frame: 5, press: ['Space'] }] } }
];

const [out, ...variants] = process.argv.slice(2);
if (!out || variants.length < 1 || variants.length > 6) {
	console.error('usage: range-card.ts <out.png> <query>=<caption> [… up to 6]');
	process.exit(2);
}
const keep = process.env['RANGE_CARD_SHOTS'];
if (keep) mkdirSync(keep, { recursive: true });

const served = await serveDir(resolve(import.meta.dirname, '../../dist'));
const browser = await chromium.launch({ args: CHROMIUM_ARGS });
const rows: { caption: string; shots: Buffer[] }[] = [];
try {
	for (const [v, variant] of variants.entries()) {
		const cut = variant.lastIndexOf('=');
		const query = variant.slice(0, cut),
			caption = variant.slice(cut + 1);
		const shots: Buffer[] = [];
		for (const [r, range] of RANGES.entries()) {
			const q = [range.query, query].filter(Boolean).join('&');
			const { png, errors } = await capture(browser, served.url, {
				...range.shot,
				name: `${v}-${r}`,
				about: caption,
				query: q
			});
			for (const e of errors) console.error(`${q}: ${e}`);
			if (keep) writeFileSync(join(keep, `${v}-${r}.png`), png);
			shots.push(png);
			console.log(`shot ${caption} / ${range.label}`);
		}
		rows.push({ caption, shots });
	}
} finally {
	await browser.close();
	await served.close();
}

// A fourth column: the close pass's upper right, twice the size, where the
// plating's detail is a few pixels across at the card's scale.
const DETAIL = { left: 640, top: 40, width: 640, height: 360 };
const COLUMNS = [...RANGES.map((r) => r.label), 'Close pass, detail (2x)'];
const W = 640,
	H = 360,
	LABEL = 220,
	HEAD = 44,
	GAP = 10;
const escape = (t: string) =>
	t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const text = (w: number, h: number, body: string, size: number, anchor = 'start', x = 12) =>
	Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><text x="${x}" y="${h / 2 + size / 3}" font-family="Segoe UI, system-ui, sans-serif" font-size="${size}" fill="#eee" text-anchor="${anchor}">${escape(body)}</text></svg>`
	);
const layers: OverlayOptions[] = [];
COLUMNS.forEach((label, c) => {
	layers.push({
		input: text(W, HEAD, label, 24, 'middle', W / 2),
		left: LABEL + GAP + c * (W + GAP),
		top: 0
	});
});
for (const [r, row] of rows.entries()) {
	const top = HEAD + r * (H + GAP);
	const lines = row.caption.split(' / ');
	layers.push({
		input: Buffer.from(
			`<svg xmlns="http://www.w3.org/2000/svg" width="${LABEL}" height="${H}">${lines
				.map(
					(l, i) =>
						`<text x="12" y="${H / 2 - ((lines.length - 1) * 30) / 2 + i * 30 + 10}" font-family="Segoe UI, system-ui, sans-serif" font-size="${i === 0 ? 30 : 20}" font-weight="${i === 0 ? 700 : 400}" fill="${i === 0 ? '#e94' : '#eee'}">${escape(l)}</text>`
				)
				.join('')}</svg>`
		),
		left: 0,
		top
	});
	for (const [c, shot] of row.shots.entries()) {
		layers.push({
			input: await sharp(shot).resize(W, H).png().toBuffer(),
			left: LABEL + GAP + c * (W + GAP),
			top
		});
	}
	layers.push({
		input: await sharp(row.shots[1]!).extract(DETAIL).resize(W, H).png().toBuffer(),
		left: LABEL + GAP + RANGES.length * (W + GAP),
		top
	});
}
await sharp({
	create: {
		width: LABEL + GAP + COLUMNS.length * (W + GAP),
		height: HEAD + rows.length * (H + GAP),
		channels: 3,
		background: '#111'
	}
})
	.composite(layers)
	.png()
	.toFile(out);
console.log(`wrote ${out}`);
