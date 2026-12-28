"""Open-loop signal replay on the simplified Minneapolis network with SUMO."""
import csv,json,itertools,subprocess as sp,tempfile,xml.etree.ElementTree as ET
from pathlib import Path
root=Path(__file__).resolve().parent
data=json.loads(sp.check_output(['node',str(root/'traces.cjs')]))
with tempfile.TemporaryDirectory() as tmp, open(root/'sumo-city.csv','w') as out:
 def xml(name,tree):
  ET.ElementTree(tree).write(Path(tmp)/name)
 def run(*args):
  sp.run(args,cwd=tmp,check=True,stdout=sp.DEVNULL)
 n,e=ET.Element('nodes'),ET.Element('edges')
 for i,(x,y) in enumerate(data['points']):
  ET.SubElement(n,'node',id=str(i),x=str(x),y=str(y),type='traffic_light')
 for i,(a,b,axis) in enumerate(data['edges']):
  ET.SubElement(e,'edge',{'id':str(i),'from':str(a),'to':str(b),'numLanes':'2','speed':'13'})
 xml('n.xml',n);xml('e.xml',e)
 run('netconvert','-n','n.xml','-e','e.xml','-o','n.net.xml','--no-turnarounds')
 net=ET.parse(Path(tmp)/'n.net.xml').getroot()
 links={}
 for c in net.findall('connection'):
  j=c.get('tl')
  if j is not None:
   links.setdefault(j,{})[int(c.get('linkIndex'))]=(data['edges'][int(c.get('from'))][2],c.get('dir') in ['l','L'])
 assert len(links)==len(data['points'])
 def color(p,ax,left):
  phase=p%10
  if phase==ax:return 'y' if p>=10 else ('g' if left else 'G')
  if left and phase==ax+2:return 'y' if p>=10 else 'G'
  return 'r'
 w=csv.writer(out);w.writerow(['seed','mode','trips','sumo_exits','lab_trip_s','sumo_trip_s','teleports','collisions'])
 for case in data['cases']:
  for light in net.findall('tlLogic'):
   j=light.get('id');conn=links[j]
   light[:]=[]
   for p,g in itertools.groupby(case['signals'][int(j)]):
    state=''.join(color(p,*conn[i]) for i in range(len(conn)))
    ET.SubElement(light,'phase',duration=str(len(list(g))),state=state)
  xml('sim.net.xml',net)
  routes=ET.Element('routes')
  ET.SubElement(routes,'vType',id='car',accel='2.6',decel='4.5',sigma='.3',tau='1.45',maxSpeed='13')
  for i,(t,edges) in enumerate(case['trips']):
   v=ET.SubElement(routes,'vehicle',id=str(i),depart=str(t),departLane='best',type='car')
   ET.SubElement(v,'route',edges=' '.join(map(str,edges)))
  xml('r.xml',routes)
  run('sumo','-n','sim.net.xml','-r','r.xml','--step-length','0.1','--end','2000','--time-to-teleport','-1','--no-warnings','--statistic-output','stats.xml','--tripinfo-output','trip.xml')
  trips=ET.parse(Path(tmp)/'trip.xml').findall('tripinfo')
  stats=ET.parse(Path(tmp)/'stats.xml')
  mean=sum(float(t.get('duration'))+float(t.get('departDelay')) for t in trips)/len(trips)
  w.writerow([case['seed'],case['mode'],len(case['trips']),len(trips),round(case['mean'],2),round(mean,2),stats.find('teleports').get('total'),stats.find('safety').get('collisions')])
