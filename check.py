"""Run with SUMO and netconvert on PATH. A controlled crossing test, not city calibration."""
from pathlib import Path
import subprocess as sp,xml.etree.ElementTree as ET,tempfile,json,csv,os
root=Path(__file__).resolve().parent
cases=json.loads(sp.check_output(['node',str(root/'calibrate.cjs')],text=True))
with tempfile.TemporaryDirectory() as td, (root/'crosscheck.csv').open('w') as out:
 os.chdir(td)
 pts=[(0,0),(-160.5,0),(160.5,0),(0,160.5),(0,-160.5)]
 Path('n.xml').write_text('<nodes>'+''.join(f'<node id="{i}" x="{x}" y="{y}" type="{"traffic_light" if not i else "priority"}"/>' for i,(x,y) in enumerate(pts))+'</nodes>')
 Path('e.xml').write_text('<edges>'+''.join(f'<edge id="i{i}" from="{i}" to="0" numLanes="2" speed="13"/><edge id="o{i}" from="0" to="{i}" numLanes="2" speed="13"/>' for i in range(1,5))+'</edges>')
 sp.run(['netconvert','-n','n.xml','-e','e.xml','-o','net.xml','--no-turnarounds'],check=True)
 net=ET.parse('net.xml');tl=net.find('tlLogic')
 links={int(c.get('linkIndex')):int(c.get('from')[1:]) for c in net.findall('connection') if c.get('tl')=='0'}
 writer=csv.writer(out);writer.writerow(['case','split','reaction_multiplier','demand','lab_exits','lab_trip_s','sumo_exits','sumo_trip_s','absolute_error_s'])
 errors={}
 for idx,group in enumerate(cases):
  for data in group:
   if idx==2 and data['factor']!=best: continue
   Path('r.xml').write_text('<routes><vType id="car" accel="2.6" decel="4.5" sigma="0" speedDev="0" length="4.8" minGap="2" tau="1.45" maxSpeed="13"/>'+''.join(f'<vehicle id="v{i}" type="car" depart="{t}" departLane="free"><route edges="i{a} o{a+1 if a%2 else a-1}"/></vehicle>' for t,a,i in data['cars'])+'</routes>')
   import itertools
   for x in list(tl):tl.remove(x)
   for p,run in itertools.groupby(data['trace']):
    state=''.join(('y' if p>=10 else 'G') if (links[i]-1)//2==p%10 else 'r' for i in range(len(links)))
    ET.SubElement(tl,'phase',duration=str(len(list(run))),state=state)
   net.write('test.xml')
   sp.run(['sumo','-n','test.xml','-r','r.xml','-e','650','--step-length','0.1','--tripinfo-output','trip.xml','--no-step-log','--no-warnings'],check=True)
   trips=ET.parse('trip.xml').findall('tripinfo')
   assert len(trips)==len(data['cars'])==data['count']
   avg=sum(float(t.get('duration'))+float(t.get('departDelay')) for t in trips)/len(trips)
   diff=abs(avg-data['time']);k=data['factor']
   if idx<2: errors[k]=errors.get(k,0)+diff
   writer.writerow([idx,'fit' if idx<2 else 'holdout',k,len(trips),data['count'],round(data['time'],3),len(trips),round(avg,3),round(diff,3)])
  best=min(errors,key=errors.get)
 print('Selected factor',best)
