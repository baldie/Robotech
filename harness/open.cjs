// open.cjs <runs...>: when the card opened, then the time from there on
const q=(a,p)=>a[Math.floor(a.length*p)];
for(const n of process.argv.slice(2)){const j=JSON.parse(require('fs').readFileSync(`${__dirname}/r/${n}.json`));let card=0;const cs=[];for(const r of j.rows)for(const c of r.ch)if(c.startsWith('card=')){cs.push(r.f+':'+c.slice(5));if(c==='card=open')card=r.f}
const from=Math.max(card+5,+(process.env.FROM??0));const r=j.rows.slice(0,-1).filter(r=>r.f>from);const c=r.map(x=>x.cpu).sort((a,b)=>a-b);const m=k=>r.reduce((a,x)=>a+x[k],0)/r.length;
console.log(n,cs.join(' '),'n',c.length,'p50',q(c,.5).toFixed(1),'p95',q(c,.95).toFixed(1),'p99',q(c,.99).toFixed(1),'over16.7',c.filter(x=>x>16.7).length,'draws',m('draws').toFixed(0),'tris',Math.round(m('tris')/1000)+'k','links',r.reduce((a,x)=>a+x.link,0),'long',[...r].sort((a,b)=>b.cpu-a.cpu).slice(0,5).map(x=>x.f+':'+x.cpu.toFixed(0)).join(' '))}
