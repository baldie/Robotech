const fs=require('fs'),D=__dirname+'/r/';const q=(a,p)=>{a=[...a].sort((x,y)=>x-y);return a.length?a[Math.min(a.length-1,Math.floor(a.length*p))]:NaN};
const tp=(rows)=>{let v='';return rows.map(r=>{for(const c of r.ch)if(c.startsWith('tp='))v=c.slice(3);return v})};
const show=(n,s,per)=>{const o=per.map(v=>v.map(r=>r.cpu));console.log(n.padEnd(4),s.padEnd(9),'n',per.map(v=>v.length).join('/'),'p50',o.map(v=>q(v,.5).toFixed(1)).join(' '),'| p95',o.map(v=>q(v,.95).toFixed(1)).join(' '),'| max',o.map(v=>v.length?Math.max(...v).toFixed(0):'-').join(' '),'| >16.7',o.map(v=>v.filter(x=>x>16.7).length).join(' '),'| draws',per.map(v=>v.length?q(v.map(r=>r.draws),.5)+'/'+Math.max(...v.map(r=>r.draws)):'-').join(' '),'link',per.map(v=>v.reduce((s,r)=>s+(r.link||0),0)).join(' '))};
const reps=(process.argv[2]||'1,2,3').split(',');
for(const n of (process.argv[3]||'t0,t1,t3,e0,e1,r0,r1,s1').split(',')){const L=reps.map(i=>D+n+'-'+i+'.json').filter(fs.existsSync).map(f=>JSON.parse(fs.readFileSync(f)).rows);
const X=L.map(rows=>{const t=tp(rows);let open=0;rows.forEach((r,i)=>{if(r.ch.some(c=>c=='card=open'))open=r.f});return rows.map((r,i)=>({...r,t:t[i]})).filter(r=>r.f>open+30&&r.f<rows.length)});
show(n,'all',X);
const phases=n[0]=='t'?{ridge:/~/,swell:/swell/,climb:/climb/,up:/\bup\b/,dig:/dig/}:n=='e1'?{lights:/Elights/,beam:/Ebeam/,walk:/Ewalk/,cool:/Ecool/}:{};
if(n!='t0')for(const[k,re]of Object.entries(phases))show(n,' '+k,X.map(v=>v.filter(r=>re.test(r.t))));
X.forEach((v,i)=>console.log('      top',[...v].sort((a,b)=>b.cpu-a.cpu).slice(0,5).map(r=>r.f+':'+r.cpu.toFixed(0)).join(' ')))}
