const fs=require('fs');const q=(a,p)=>{a=[...a].sort((x,y)=>x-y);return a.length?a[Math.min(a.length-1,Math.floor(a.length*p))]:NaN};
const segs={fall:{before:[122,352],'fall frame':[353,356],sink:[354,560],rubble:[561,638]},soldier:{shot:[150,154],outside:[155,345],searching:[350,850]}};
const arms=process.argv.slice(3), seg=segs[process.argv[2]];
for(const [s,[a,b]] of Object.entries(seg)) for(const n of arms){const per=[1,2,3].map(i=>`/tmp/h/r/${n}-${i}.json`).filter(f=>fs.existsSync(f)).map(f=>JSON.parse(fs.readFileSync(f)).rows.filter(r=>r.f>=a&&r.f<=b));
const o=per.map(v=>v.map(r=>r.cpu));console.log(s.padEnd(10),n.padEnd(8),'p50',o.map(v=>q(v,.5).toFixed(1)).join(' '),'| p95',o.map(v=>q(v,.95).toFixed(1)).join(' '),'| max',o.map(v=>Math.max(...v).toFixed(0)).join(' '),'| >16.7',o.map(v=>v.filter(x=>x>16.7).length).join(' '),'| draws',per.map(v=>q(v.map(r=>r.draws),.5)+'/'+Math.max(...v.map(r=>r.draws))).join(' '),'link',per.map(v=>v.reduce((s,r)=>s+(r.link||0),0)).join(' '))}
