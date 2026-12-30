import json,sys,statistics as st
for r in sys.argv[2:]:
  for a in sys.argv[1].split(','):
    rows=json.load(open("/tmp/claude-0/-home-user-Robotech/8145cbd5-83f6-5aa4-b0c7-1558c55b5451/scratchpad/r/%s-%s.json"%(a,r)))['rows']
    i=next(k for k,x in enumerate(rows) if x['f']>1500 and x['draws']>=78 and x['meshes']>=90 and x['f']<1920)
    e=next(k for k,x in enumerate(rows) if k>=i and x['draws']>=94)
    w=rows[i:e+1]; c=[x['cpu'] for x in w]
    print(r,a.ljust(9),'first f',w[0]['f'],'n',len(w),'max %.0f over %d p50 %.1f all-run p50 %.1f heap %.0f'%(max(c),sum(v>16.67 for v in c),st.median(c),st.median(x['cpu'] for x in rows),rows[-1]['heap']),'over:',[round(v) for v in c if v>16.67])
