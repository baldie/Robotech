import json,sys
for n in sys.argv[2:]:
    d=json.load(open(f'{sys.argv[1]}/{n}.json')); g=d['g']; M=g['marks']
    r=[m for m in M if m[1]=='data-biome-ready' and m[2]][-1][0]; j=[m for m in M if m[2]=='join'][0][0]
    c=[m for m in M if m[1]=='cover' and m[2]=='down'][-1][0]; k=[m for m in M if m[1]=='did' and m[2].startswith('Key')][0][0]
    fr=[f for f in g['frames'] if f[0]>c and f[0]<k]
    print(n,'join>ready %.1f ready>down %.2f join>down %.1f'%((r-j)/1000,(c-r)/1000,(c-j)/1000),'links r>c',sum(r<l['t']<=c for l in g['links']),'after c',sum(c<l['t']<k for l in g['links']),'total',sum(l['t']<k for l in g['links']),'worst behind',round(max(f[1] for f in g['frames'] if r<f[0]<=c)),'worst flying',sorted((round(f[1]) for f in fr),reverse=True)[:4],'err',len(d['errors']))
