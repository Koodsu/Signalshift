"""Paired bootstrap for the added value of route reports, resampling entire seeds."""
import csv, random, statistics
from collections import defaultdict
def summarize(path,kind):
 groups=defaultdict(lambda:[0,0,0])
 with open(path) as f:
  for r in csv.DictReader(f):
   if int(r['variant']) or (r['mode'],r['gps']) not in [('2','0'),('4','50')]:continue
   if kind=='city' and r['size']!='13':continue
   if kind=='fresh' and (r['size']!='5' or r['load']!='0.5'):continue
   slot=groups[r['seed']]
   idx=int(r['mode'])//2-1
   slot[idx]+=float(r['loss_s'])
   if idx==0:slot[2]+=int(r['finished'])
 vals=list(groups.values())
 rand=random.Random(10203)
 def diff(a):
  return sum(x[1]-x[0] for x in a)/sum(x[2] for x in a)
 sample=sorted(diff(rand.choices(vals,k=len(vals))) for _ in range(2000))
 print(kind,len(vals),'seeds',*[round(x,4) for x in (diff(vals),sample[50],sample[1949])])
for f,k in [('main','main'),('short','short'),('variants','fresh'),('variants','city')]:summarize(f+'.csv',k)
