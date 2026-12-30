// node diff.cjs <phase> <A,A..> <B,B..>: inclusive ms a frame by function name in that phase, largest differences
const fs=require('fs');const [,,ph,A,B]=process.argv;
const run=(f,self)=>{const j=JSON.parse(fs.readFileSync(f+'.json')),p=j.profile;const rs=j.rows.slice(0,-1).filter(r=>r.phase===ph);const lo=rs[0].from,hi=rs.at(-1).to;const N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
const nm=n=>(n.callFrame.functionName||'anon:'+n.callFrame.lineNumber);const cache=new Map();const st=id=>{let s=cache.get(id);if(!s){s=new Set();let n=N.get(id);if(self)s.add(nm(n));else while(n){s.add(nm(n));n=N.get(par.get(n.id))}cache.set(id,s)}return s};
let t=p.startTime;const o={};p.samples.forEach((s,k)=>{t+=p.timeDeltas[k];if(t<lo||t>hi)return;for(const k2 of st(s))o[k2]=(o[k2]??0)+p.timeDeltas[k]/1000/rs.length});return o};
for(const self of [false,true]){const avg=l=>{const o={};const fs2=l.split(',');for(const f of fs2)for(const[k,v]of Object.entries(run(f,self)))o[k]=(o[k]??0)+v/fs2.length;return o};const a=avg(A),b=avg(B);
const ks=[...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>[k,a[k]??0,b[k]??0]).sort((x,y)=>(y[1]-y[2])-(x[1]-x[2]));console.log(self?'SELF':'INCL');for(const[k,x,y]of ks.slice(0,self?14:30))console.log('  ',k.padEnd(34),x.toFixed(2),y.toFixed(2),(x-y).toFixed(2))}
