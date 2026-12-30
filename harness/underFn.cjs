// node under.cjs <json> <fn>: per frame, under each distinct <fn> (by line), inclusive ms of its direct callees
const fs=require('fs');const [,,f,fn]=process.argv;const j=JSON.parse(fs.readFileSync(f));const p=j.profile;
const N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
const key=id=>{let x=N.get(id),kid=null,path=[];while(x){path.push(x);x=N.get(par.get(x.id))}const i=path.findIndex(n=>n.callFrame.functionName===fn);if(i<0)return null;const c=path[i].callFrame;const k1=path[i-1]?.callFrame.functionName??'(self)',k2=path[i-2]?.callFrame.functionName??'';return `${c.url.split('/').pop().split('-')[0]}:${c.lineNumber+1} > ${k1} > ${k2}`};
const K=new Map(p.nodes.map(n=>[n.id,key(n.id)]));let t=p.startTime,i=0;const out={};
p.samples.forEach((s,k)=>{t+=p.timeDeltas[k];while(i<j.rows.length&&t>j.rows[i].to)i++;if(i>=j.rows.length||t<j.rows[i].from)return;const h=K.get(s);if(h){const o=out[j.rows[i].f]??={};o[h]=(o[h]??0)+p.timeDeltas[k]/1000}});
for(const [fr,o] of Object.entries(out)){const e=Object.entries(o).sort((a,b)=>b[1]-a[1]);console.log(`f${fr} cpu ${j.rows[fr-1].cpu.toFixed(0)}: `+e.slice(0,6).map(([k,v])=>`${k} ${v.toFixed(1)}`).join(' | '))}
