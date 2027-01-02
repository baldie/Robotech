// ab.cjs: main against the fix per pair: p50 p95 from the card to frame 701, house planning in a step, longest frame in the 90 after the first press
const q=(a,p)=>a[Math.floor(a.length*p)];const med=a=>[...a].sort((x,y)=>x-y)[a.length>>1];const R={mainx:[],fixb:[]};
for(const s of [5,11])for(const k of [1,2,3,4])for(const b of ['mainx','fixb']){const j=JSON.parse(require('fs').readFileSync(`${__dirname}/r/${b}-earth8-${k}-s${s}1.json`));let pl=0;for(const r of j.rows)for(const x of r.ch)if(/^plan\d/.test(x))pl+=+x.match(/ms:([\d.]+)/)[1];
const c=j.rows.filter(r=>r.f>140&&r.f<701).map(r=>r.cpu).sort((a,b)=>a-b);const sal=Math.max(...j.rows.filter(r=>r.f>174&&r.f<=264).map(r=>r.cpu));const o=[q(c,.5),q(c,.95),pl,sal];R[b].push(o);console.log(b,'town',s,'pair',k,'p50 p95 plan longest',o.map(x=>x.toFixed(1)).join(' '))}
for(const b in R)console.log(b,'medians',[0,1,2,3].map(i=>med(R[b].map(r=>r[i])).toFixed(1)).join(' '));
console.log('fix minus main, p95 by pair',R.fixb.map((r,i)=>(r[1]-R.mainx[i][1]).toFixed(1)).join(' '));
