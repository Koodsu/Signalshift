from pathlib import Path
import csv,collections
def read(file):
 with open(file+'.csv') as f:
  it=csv.reader(f);h=next(it)
  return h,list(it)
h,main=read('main')
variants,short=read('variants')[1],read('short')[1]
assert len(main)==800 and len(variants)==716 and len(short)==6000
comfort=read("comfort")[1]
assert len(comfort)==400
cases=collections.defaultdict(dict)
for r in main+variants+short+comfort:
 assert r[7]==r[9] and int(r[10])<4800 and len(r)==41,r
 case=cases[tuple(r[:4])]
 k=tuple(map(int,(r[4],r[5],r[32])))
 assert k not in case
 case[k]=r
assert len(cases)==2292,len(cases)
for k,c in cases.items():
 assert len({(r[7],r[16]) for r in c.values()})==1,k
 assert all(t in c for t in [(1,0,0),(2,0,0),(4,50,0)])
 if (4,0,0) in c:
  for v in [(4,0,0),(4,50,1)]:
   assert c[v][7:31]==c[2,0,0][7:31] and c[v][35:39]==c[2,0,0][35:39],k
with open('results.csv','w') as out:
 w=csv.writer(out,lineterminator='\n');w.writerow(h);w.writerows(sorted(main+variants+short+comfort))
for name,rows in [('main',main),('short',short),('variants',[r for r in variants if r[2]=='5' and r[3]=='0.5']),('city',[r for r in variants if r[2]=='13']),('stress',[r for r in variants if r[3]=='1'])]:
 def total(a,k):return sum(float(r[k]) for r in a)
 print(name)
 for m,variant in [(1,0),(2,0),(3,0)]+[(4,v) for v in range(6)]:
  a=[r for r in rows if int(r[4])==m and int(r[32])==variant and (m!=4 or r[5]=='50')]
  if not a:continue
  if m==1:base=a
  print(m,variant,len(a),int(total(a,9)),round(total(a,11)/total(a,9),3),*[round(100*(total(a,k)/total(base,k)-1),2) for k in (11,13,15,18,38)],int(total(a,36)),sum(float(r[11])<float(cases[tuple(r[:4])][1,0,0][11]) for r in a))
