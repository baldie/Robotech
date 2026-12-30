// node fn.cjs <json> <fn regex>: frames where matching functions ran (inclusive ms), with that frame's CPU
const fs=require('fs');const [,,f,re]=process.argv;const j=JSON.parse(fs.readFileSync(f));const p=j.profile,R=new RegExp(re);
const N=new Map(p.nodes.map(n=>[n.id,n])),par=new Map();for(const n of p.nodes)for(const c of n.children??[])par.set(c,n.id);
const hit=new Map(p.nodes.map(n=>{let x=n,h=null;while(x){if(R.test(x.callFrame.functionName))h=x.callFrame.functionName;x=N.get(par.get(x.id))}return[n.id,h]}));
let t=p.startTime,i=0;const out={};const rows=j.rows;p.samples.forEach((s,k)=>{t+=p.timeDeltas[k];while(i<rows.length&&t>rows[i].to)i++;if(i>=rows.length||t<rows[i].from)return;const h=hit.get(s);if(h){const o=out[rows[i].f]??={};o[h]=(o[h]??0)+p.timeDeltas[k]/1000}});
console.log(f.split('/').pop(),Object.entries(out).filter(([,o])=>Object.values(o).some(v=>v>0.9)).map(([f,o])=>`f${f}(${rows[f-1].cpu.toFixed(0)}ms) `+Object.entries(o).map(([k,v])=>k+' '+v.toFixed(1)).join(', ')).join(' | '));
