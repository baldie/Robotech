const fs=require('fs');const q=(a,p)=>{a=[...a].sort((x,y)=>x-y);return a[Math.floor(a.length*p)]};
for(const a of (process.argv[2]||'d,g,b,c,f,e').split(',')){const L=[1,2,3].map(i=>JSON.parse(fs.readFileSync(`r/${a}-${i}.json`)));const o=[];for(const j of L){let open=0,fall=0,sc='';for(const r of j.rows){if(r.ch.includes('card=open'))open=r.f;if(r.ch.some(c=>/^fallen=/.test(c)))fall=r.f}
const v=j.rows.filter(r=>r.f>open+30&&r.f<j.rows.length);const c=v.map(r=>r.cpu);const nf=v.filter(r=>r.f!==fall).map(r=>r.cpu);
o.push({p50:q(c,.5).toFixed(1),p95:q(c,.95).toFixed(1),max:Math.max(...nf).toFixed(0),over:c.filter(x=>x>16.7).length,fall:fall?fall+':'+j.rows[fall-1].cpu.toFixed(0):'-',draws:q(v.map(r=>r.draws),.5)+'/'+Math.max(...v.map(r=>r.draws)),link:v.reduce((s,r)=>s+r.link,0),n:v.length})}
console.log(a,...['p50','p95','max','over','fall','draws','link','n'].map(k=>k+' '+o.map(x=>x[k]).join(' ')+' |'))}
