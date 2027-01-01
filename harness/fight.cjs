// fight.cjs <from> <to> <runs...>: who is about, per 150 frames, and the time
const S=__dirname;const [a,b,...ns]=process.argv.slice(2);
for(const n of ns){const j=JSON.parse(require('fs').readFileSync(`${S}/r/${n}.json`));let sc='',foot='';const out=[];
for(const r of j.rows){for(const c of r.ch){if(c.startsWith('scouts='))sc=c.slice(7);if(c.startsWith('foot='))foot=c.slice(5)}
if(r.f>=+a&&r.f<=+b&&(r.f-a)%150===0){const p=foot.split(',').map(Number);const st={};let near=0;for(const s of sc.split('|')){const [k,xz]=s.split(':');st[k]=(st[k]??0)+1;if(xz){const [x,z]=xz.split(',').map(Number);if(Math.hypot(x-p[0],z-p[2])<80)near++}}out.push(`f${r.f} ${JSON.stringify(st)} near80:${near} @${p[0]|0},${p[2]|0}`)}}
console.log(n);console.log('  '+out.join('\n  '))}
