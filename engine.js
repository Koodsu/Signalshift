const range=n=>Array.from({length:n},(_,i)=>i),clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const modes=['Fixed time','Vehicle detection','Coordinated','Q-learning hybrid','Route-aware'],phases=['East / west','North / south','E/W left turn','N/S left turn','Walk']
const key=(a,b)=>Math.min(a,b)+'-'+Math.max(a,b)
function grid(n=5){
 const pts=range(n*n).map(i=>[(i%n+.5)*600/n,(Math.floor(i/n)+.5)*600/n]),pairs=[]
 pts.forEach((_,i)=>{if(i%n)pairs.push([i-1,i]);if(i>=n)pairs.push([i-n,i])})
 return {pts,pairs,n,name:'Midtown grid'}
}
function geo(data){
 let pts=[],pairs=[],ids=new Map(),seen=new Set()
 function id(p){
  if(!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1]))throw Error('Invalid coordinate')
  let k=p.slice(0,2).map(x=>x.toFixed(5)).join()
  if(!ids.has(k)){ids.set(k,pts.length);pts.push(p.slice(0,2))}
  return ids.get(k)
 }
 for(let f of data.features){
  const g=f.geometry
  if(!g||!['LineString','MultiLineString'].includes(g.type))continue
  for(let line of g.type==='LineString'?[g.coordinates]:g.coordinates){
   let prev=null
   for(let p of line){
    let n=id(p)
    if(prev!==null&&prev!==n&&!seen.has(key(prev,n))){pairs.push([prev,n]);seen.add(key(prev,n))}
    prev=n
    if(pts.length>100)throw Error('Crop to 100 vertices or fewer')
   }
  }
 }
 if(pts.length<5)throw Error('Provide at least five connected vertices')
 let xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),mx=(Math.max(...xs)+Math.min(...xs))/2,my=(Math.max(...ys)+Math.min(...ys))/2
 let cos=Math.abs(my)<90?Math.cos(my*Math.PI/180):1
 let span=Math.max((Math.max(...xs)-Math.min(...xs))*cos,Math.max(...ys)-Math.min(...ys))
 if(!span)throw Error('Empty extent')
 return {pts:pts.map(([x,y])=>[300+(x-mx)*510*cos/span,300-(y-my)*510/span]),pairs,name:'Imported streets'}
}
class Network{
 constructor(raw,closed=[]){
  this.raw=raw;this.p=raw.pts;this.out=this.p.map(()=>[]);this.inc=this.p.map(()=>[]);this.edges=[]
  for(let [i,j] of raw.pairs)if(!closed.includes(key(i,j)))for(let [a,b] of [[i,j],[j,i]]){
   let [x,y]=this.p[a],dx=this.p[b][0]-x,dy=this.p[b][1]-y,l=Math.hypot(dx,dy)
   let e={a,b,x,y,l,dx:dx/l,dy:dy/l,len:raw.meters?l*raw.meters:raw.n?150:clamp(l*1.25,55,240),axis:+(Math.abs(dy)>Math.abs(dx)),id:this.edges.length}
   this.edges.push(e);this.out[a].push(e);this.inc[b].push(e)
  }
  this.paths=this.routes(-1)
  if(this.paths.some((row,i)=>this.p.some((_,j)=>i!==j&&!row[j])))throw Error('Keep every junction connected')
  const near=(x,y)=>this.p.map(([u,v],i)=>[Math.hypot(x-u,y-v),i]).sort((a,b)=>a[0]-b[0])[0][1]
  this.west=near(0,300);this.east=near(600,300)
  if(this.east===this.west){this.west=0;this.east=this.p.length-1}
  this.main=this.path(this.west,this.east,this.paths)
 }
 routes(block){
  let table=this.p.map(()=>[])
  this.p.forEach((_,dest)=>{
   let dist=this.p.map(()=>Infinity),used=new Set();dist[dest]=0
   for(let n=0;n<this.p.length;n++){
    let i=-1,min=Infinity
    for(let j=0;j<dist.length;j++)if(!used.has(j)&&dist[j]<min){i=j;min=dist[j]}
    if(i<0)break
    used.add(i)
    for(let e of this.inc[i])if(e.id!==block&&min+e.len<dist[e.a]){
     dist[e.a]=min+e.len;table[e.a][dest]=e
    }
   }
  })
  return table
 }
 path(a,b,r){
  let result=[]
  while(a!==b&&result.length<this.p.length){let e=r[a][b];if(!e)return [];result.push(e);a=e.b}
  return result
 }
}
function demand(net,seed,scenario,level=1){
 let rand=rng(seed),n=net.p.length,id=0,pick=()=>Math.floor(rand()*n)
 return range(600).map(t=>{
  let cars=[],walks=[],surge=scenario===2&&t>=105&&t<345
  for(let k=0;k<Math.ceil(n/2);k++)if(rand()<(net.raw.volume?net.raw.volume/(3600*Math.ceil(n/2)):(surge?.32:scenario===3?.055:.17))*level){
   let a=pick(),b=pick()
   if(net.raw.volume){if(rand()<.32){a=net.east;b=net.west}}
   else if(surge&&rand()<.65)a=Math.floor(n/2)
   else if(scenario===0&&rand()<.65){
    if(net.raw.n){let g=net.raw.n;a=g*Math.floor(rand()*g);b=a+g-1;if(rand()<.28)b=g*Math.floor(rand()*g)+g-1}
    else{a=net.west;b=net.east}
   }
   if(a===b)b=(a+1)%n
   let bus=rand()<.052
   cars.push({id:++id,a,b,bus,pax:bus?18+Math.floor(rand()*23):1+Number(rand()<.3),max:bus?10:11+rand()*4,acc:bus?1.5:1.9+rand()*1.3})
  }
  if(rand()<.32)walks.push(pick())
  for(let v of cars)profile(v,seed)
  return {cars,walks}
 })
}
function turn(e,next){
 if(!next)return e.axis
 return e.dx*next.dy-e.dy*next.dx<-.45?2+e.axis:e.axis
}
class Sim{
 constructor(net,mode,q=[],training=false,seed=1,plan=plans[0]){
  this.net=net;this.plan=plan;this.mode=mode;this.seed=seed;this.q=q;this.train=training;this.random=rng(seed)
  this.sig=net.p.map(()=>({phase:0,age:0,clear:0,wait:[0,0,0,0,0],ped:[],crossing:[],claims:[],box:[],yellow:false,serial:0,scores:[],reason:'Initial green',forecast:0}))
  this.lanes=net.edges.map(()=>[[],[]]);this.t=0;this.cars=[];this.queue=[];this.routes=net.paths;this.block=-1
  this.done=this.count=this.delay=this.people=this.pdelay=this.fuel=this.walked=this.walkDelay=this.changes=this.detours=this.maxWait=0
  this.stops=0;this.reserved=[];this.clock=0;this.stopped=0;this.losses=[];this.freeSum=0;this.peakBrake=0;this.peakAccel=0;this.brakes=0;this.jerk=0;this.samples=0;this.closeCalls=0;this.holds=0;this.switches=0;this.advised=0;this.releases=0;this.discharge=[];this.lastRelease=[];this.redHolds=0;this.blocked=0;this.lefts=[0,0];this.yellowGo=0;this.yellowStop=0;this.pedHolds=0;this.caps=0;this.queuedThrough=0;this.queueGaps=[];this.through=0;this.energy=0;this.history=[];this.times=[];this.ambulance=null;this.medTimes=[];this.waiting=0
 }
 setBlock(id){
  this.block=id;this.routes=id===-1?this.net.paths:this.net.routes(id)
  for(let v of this.cars)if(v.next?.id===id)this.detours++
 }
 space(e,l){
  if(!e||e.id===this.block)return false
  let last=this.lanes[e.id][l].at(-1)
  return !last||last.x-last.length>=9
 }
 forecast(){
  this.sig.forEach(s=>{s.future=[0,0,0,0,0];s.eta=null;s.em=-1;s.wave=[0,0,0,0,0]})
  if(this.mode===4)gpsForecast(this)
  if(this.mode<2)return
  for(let v of this.cars){
   let e=v.e,eta=(e.len-v.x)/Math.max(5,v.speed),next=v.next
   for(let h=0;h<3&&next;h++){
    let s=this.sig[e.b],p=turn(e,next)
    // Local sensors reveal the next exit, not the full driver itinerary.
    if(h===0&&next&&eta<10&&v.speed>3&&this.sig[e.b].phase===p){
     const down=this.sig[next.b],arrival=eta+next.len/Math.max(6,v.speed)
     if(arrival<30)down.wave[next.axis]+=1-arrival/35
    }
    if(!v.med)break
    if(v.med&&eta<32){s.eta=Math.ceil(eta);s.em=p}
    e=next;eta+=e.len/13;next=this.routes[e.b][v.b]
   }
  }
 }
 control(i,fault){
  let s=this.sig[i],scores=[0,0,0,0,0],d=[0,0,0,0,0],stops=0
  for(let e of this.net.inc[i])for(let lane of this.lanes[e.id]){
   for(let v of lane){
    let left=e.len-v.x
    if(v.speed<.5)stops++
    if(v.b===i||!v.next)continue
    let p=turn(e,v.next),available=this.space(v.next,0)||this.space(v.next,1)
    if(left<=38&&available&&lane[0]===v)d[p]++
    if(available&&lane[0]===v){
     let fill=this.lanes[v.next.id].reduce((a,l)=>a+l.length,0)*7/(2*v.next.len)
     scores[p]+=(left<40?3.5:left<85?1.3:.45)*(1+v.still/12)*Math.max(.12,1-fill)*(v.bus?1.8:1)
    }
   }
  }
  d[4]=s.ped.length;scores[4]=s.ped.length*1.6
  for(let j=0;j<5;j++){
   s.wait[j]=d[j]&&(s.phase!==j||s.clear)?s.wait[j]+1:0
   scores[j]+=s.wait[j]*.16+Math.min(1.4,s.future[j]*.85)
  }
  for(let j=0;j<4;j++)if(s.wave[j]>=2)scores[j]+=Math.min(2,s.wave[j]*.5)
  if(s.em>=0)scores[s.em]+=s.eta<17?32:3
  s.scores=scores;s.forecast=s.future.reduce((a,b)=>a+b,0);s.stops=stops
  if(transition(this,s))return
  let p=s.phase,target=p,why='Minimum green',local=fault?.i===i
  if(local&&fault.type==='out'){s.reason='Signal out · stop control';return}
  if(this.mode===0||local){
   target=timed(this,s,i)
   why=local?'Sensor offline · timer':'Scheduled cycle'
  }else if(s.age>=(p===4?6:5)){
   let oldest=s.wait.indexOf(Math.max(...s.wait))
   if(s.wait[oldest]>=26){target=oldest;why='Long wait override'}
   else{
    why='Local detector'
    if(!d[p]||s.age>=22)for(let j=1;j<5;j++)if(d[(p+j)%5]){target=(p+j)%5;break}
   }
  }
  s.reason=why
  if(target!==p)beginChange(s,target)
 }
 step(row,dispatch=false,fault=null){
  this.t++;this.fault=fault
  for(let i of row.walks)this.sig[i].ped.push({at:this.t,speed:.93+hash(this.t+i*933,this.seed)*.72,warm:this.warming})
  let incoming=row.cars
  if(dispatch)incoming=[profile({id:-this.t,a:this.net.west,b:this.net.east,med:true,pax:2,max:16,acc:3.4},this.seed),...incoming]
  for(let car of incoming){
   let v={...car,born:this.clock,speed:0,x:0,still:0,delay:0,warm:!!this.warming,react:0,stuck:false,prev:null,box:null,lc:0,change:null,held:0,signal:-1,accel:0}
   if(!v.length)profile(v,this.seed)
   if(v.warm)v.id+=1000000
   if(v.med){this.ambulance=v;this.queue.unshift(v)}else this.queue.push(v)
   if(!v.warm){this.count++;this.people+=v.pax}
  }
  for(let v of this.cars){
   v.prev=[v.e,v.x,v.l,v.box];v.next=this.routes[v.e.b][v.b]
   v.kind=direction(v.e,v.next)
  }
  this.congested=this.queue.length>this.net.p.length||this.cars.length>this.net.edges.length*3.5
  this.forecast()
  for(let i=0;i<this.sig.length;i++){
   let s=this.sig[i]
   const serial=s.serial
   if(this.mode>=2)adaptive(this,i,fault);else this.control(i,fault)
   if(serial!==s.serial&&!this.warming)this.switches++
   if(!s.clear&&s.phase===4&&(s.age<=3||(!s.crossing.length&&s.ped.length&&s.age>18))&&!(fault?.i===i&&fault.type==='out')){
    for(let ped of s.ped){ped.x=0;s.crossing.push(ped)}
    s.ped.length=0
   }
   for(let p of s.ped)if(!p.warm)this.walkDelay++
  }
  this.admit()
  for(let v of this.cars)if(!v.res&& !v.box&&v.x>12&&v.e.len-v.x>32&&v.lc<=this.clock)changeLane(this,v)
  for(let sub=0;sub<10;sub++){
   this.clock++
   for(let s of this.sig)if(s.crossing.length){
    for(let k=s.crossing.length-1;k>=0;k--){
     let p=s.crossing[k];p.x+=p.speed*.1
     if(p.x>=13){if(!p.warm)this.walked++;s.crossing.splice(k,1)}
    }
   }
   for(let j=0;j<this.lanes.length;j++){
    let pair=this.lanes[j]
    for(let l=0;l<2;l++){
     let lane=pair[l]
     for(let k=0;k<lane.length;k++){
      let v=lane[k];if(v.last===this.clock)continue
      v.last=this.clock
      if(move(this,v,lane[k-1]))lane.splice(k--,1)
     }
    }
   }
  }
  this.waiting=this.queue.length
  for(let v of this.queue){v.delay++;v.still++;if(!v.warm)this.stopped++}
  this.cars=this.cars.filter(v=>!v.finished)
  for(let v of this.cars)if(v.speed<.5)this.waiting++
  if(this.nav)closeForecast(this)
  if(this.t>0&&this.t%5===0)this.history.push([this.t,this.count,this.done,this.waiting,this.queue.length,this.delay.toFixed(2),this.pdelay.toFixed(2),this.walkDelay,this.fuel.toFixed(3),this.medTimes.at(-1)??'',this.stops,this.stopped.toFixed(1),this.peakBrake.toFixed(2),this.queuedThrough,this.brakes,this.jerk/Math.max(1,this.samples),this.closeCalls,this.switches,this.holds,this.advised])
 }
 admit(){
  this.queue=this.queue.filter(v=>{
   let e=this.routes[v.a][v.b]
   if(e){
    let next=this.routes[e.b][v.b],preferred=direction(e,next)<0?0:direction(e,next)>0?1:+(this.lanes[e.id][0].length>this.lanes[e.id][1].length)
    for(let l of [preferred,1-preferred])if(this.space(e,l)&&!this.reserved[2*e.id+l]){
     v.e=e;v.l=l;v.next=next;v.kind=direction(e,next)
     this.lanes[e.id][l].push(v);this.cars.push(v);return false
    }
   }
   return true
  })
 }
}
const plans=[[28,18,6,6,4,0],[35,16,6,6,4,13],[32,21,7,7,4,12],[21,21,6,6,4,11],[16,16,5,5,4,0],[24,24,8,8,4,0],[43,15,5,5,4,14],[20,16,5,5,4,12]]
const hash=(i,s)=>{let x=Math.imul(i^s,0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return ((x^(x>>>16))>>>0)/4294967296}
function profile(v,seed){
 let random=rng((hash(v.id,seed)*4294967296)>>>0)
 let r=random(),k=v.med?0:r<.17?0:r<.72?1:r<.91?2:3
 v.style=['Assertive','Typical','Cautious','Distracted'][k]
 v.truck=!v.med&&!v.bus&&random()<.075
 v.length=v.bus?12:v.truck?9+random()*5:4+random()*1.2
 v.max*=v.truck?.81:[1.09,1,.92,.95][k]
 v.acc*=v.truck?.52:[1.13,1,.83,.94][k]
 v.brake=(v.bus||v.truck?1.6:2.2)*(.9+random()*.25)
 v.head=[1.05,1.45,1.85,1.65][k]+random()*.25
 v.gap=1.6+random()*.85
 v.reaction=[.55,.8,1.15,1.5][k]+random()*.32
 v.hesitate=random()<[.02,.07,.14,.42][k]?.5+1.2*random():0
 v.accept=[3.7,4.8,6.1,5.3][k]+random()
 v.bias=random()-.5
 return v
}
function direction(e,next){
 if(!next)return 0
 let cross=e.dx*next.dy-e.dy*next.dx
 return cross<-.45||e.a===next.b?-1:cross>.45?1:0
}
function timed(m,s,i){
 const plan=m.plan
 if(!s.offset){
  s.offset=true
  let period=plan.slice(0,5).reduce((a,b)=>a+b,22)
  let n=(period-Math.round((m.net.p[i][0]-m.net.p[0][0])/120*plan[5])%period)%period
  for(let j=0;j<5;j++){
   if(n<plan[j]+(j===4?2:5)){s.phase=j;s.age=Math.min(n+1,plan[j]);return j}
   n-=plan[j]+(j===4?2:5)
  }
 }
 return s.age>plan[s.phase]?(s.phase+1)%5:s.phase
}
function beginChange(s,to){
 s.pending=to;s.clear=s.phase===4?2:5;s.yellow=s.phase!==4;s.serial++
}
function transition(m,s){
 if(s.clear){
  if(s.clear===3&&s.claims.some(v=>v.commit&&v.speed>0.5&&v.e.len-v.x<Math.max(3,v.speed))){
   s.reason='Committed vehicle · extend amber';return true
  }
  s.clear--;s.yellow=s.clear>2
  if(!s.clear){
   if(s.crossing.length||s.box.length||s.claims.length){
    if(s.crossing.length)m.pedHolds++
    if(s.box.length)m.redHolds++
    s.clear=1;s.reason='Clearing occupied junction';return true
   }
   s.phase=s.pending;s.age=0
  }else return true
 }
 s.age++;return false
}
function changeLane(m,v){
 let pair=m.lanes[v.e.id],lane=pair[v.l],other=pair[1-v.l],i=lane.indexOf(v),lead=lane[i-1]
 let align=v.kind!==0&&(v.kind<0?0:1)!==v.l
 let passing=v.kind===0&&lead&&lead.speed+1<v.max&&lead.x-v.x<24
 if(!align&&!passing)return
 let j=0
 while(j<other.length&&other[j].x>v.x)j++
 let front=other[j-1],rear=other[j]
 if(front&&front.x-front.length-v.x<v.gap+v.speed*v.head+Math.max(0,v.speed-front.speed)*1.4)return
 if(rear&&v.x-v.length-rear.x<rear.gap+rear.speed*rear.head+Math.max(0,rear.speed-v.speed)*1.5)return
 if(passing&&front&&front.x<lead.x+18)return
 lane.splice(i,1);other.splice(j,0,v);v.change={from:v.l,start:m.clock};v.l=1-v.l;v.lc=m.clock+65;m.changes++
}
function release(m,v,s){
 m.reserved[2*v.res.edge.id+v.res.l]=null;s.claims.splice(s.claims.indexOf(v),1);v.res=null
}
function permitted(m,v,s,dist){
 let p=turn(v.e,v.next),broken=m.fault?.i===v.e.b&&m.fault.type==='out',permissive=v.kind<0&&s.phase===v.e.axis
 if(s.crossing.length)return false
 if(broken){
  if(v.stopGrant===v.e.id)return true
  if(v.still>=2&&dist<5&&!s.box.length&&!s.claims.some(a=>a!==v)){v.stopGrant=v.e.id;return true}
  return false
 }
 if(s.phase!==p&&!permissive)return false
 if(s.clear){
  if(!s.yellow)return false
  if(v.signal!==s.serial){
   v.signal=s.serial
   let stopping=v.speed*v.reaction+v.speed*v.speed/(2*v.brake)
   v.commit=v.speed>1&&dist<stopping*(1+.15*v.bias)&&dist/Math.max(1,v.speed)<s.clear-2+.05
   if(v.commit)m.yellowGo++;else m.yellowStop++
  }
  if(!v.commit)return false
 }
 if(permissive&&!v.res){
  for(let e of m.net.inc[v.e.b])if(e.dx*v.e.dx+e.dy*v.e.dy<-.65){
   for(let lane of m.lanes[e.id]){
    let u=lane[0]
    if(u&&u.kind>=0&&(e.len-u.x)/Math.max(4,u.speed)<v.accept)return false
   }
  }
 }
 return true
}
function exitLane(m,v,s){
 const next=v.next
 if(!next||next.id===m.block)return -1
 let pref=v.kind<0?0:v.kind>0?1:v.l
 for(let l of [pref,1-pref]){
  let held=m.reserved[2*next.id+l]
  if(held&&held!==v)continue
  let tail=m.lanes[next.id][l].at(-1)
  if(tail&&tail.x-tail.length<v.length+v.gap){
   if(!tail.box||tail.box.from!==v.e||tail.box.l!==v.l||v.kind||tail.box.kind||tail.speed<4||tail.x+21-tail.length<4)continue
   let roadahead=m.lanes[next.id][l].at(-2)
   if(roadahead&&roadahead.x-roadahead.length<tail.length+v.length+2*v.gap)continue
  }
  let free=true
  for(let a of s.claims)if(v!==a&&(v.kind<0||a.kind<0||v.e.axis!==a.e.axis)){free=false;break}
  for(let a of s.box){
   if(a.e===next&&a.l===l&&a===tail&&a.box.from===v.e&&a.box.l===v.l&&!v.kind&&!a.box.kind)continue
   if(a.e===next&&a.l===l){free=false;break}
   let b=a.box
   if(b.from===v.e&&b.l===v.l){free=false;break}
   if(b.from!==v.e&&(v.kind<0||b.kind<0||v.e.axis!==b.from.axis)){free=false;break}
  }
  if(free)return l
 }
 return -1
}
function bendLimit(v,kind){return kind?(kind<0?7.3:5.7)*(v.truck||v.bus?.77:1):v.max}
function arc(kind){return kind<0?23:kind>0?14:21}
function move(m,v,lead){
 let e=v.e,dist=e.len-v.x,end=v.b===e.b,s=m.sig[e.b],old=v.speed
 let gap=lead?lead.x-lead.length-v.x:Infinity,dv=lead?old-lead.speed:0
 v.advice=null
 let limit=v.max,open=true,nl=-1
 if(v.box){
  limit=bendLimit(v,v.box.kind)
  if(v.x>=v.length-.01){
   let list=v.box.s.box;list.splice(list.indexOf(v),1);v.box=null
  }
 }
 if(!end&&dist<95){
  if(v.kind)limit=Math.min(limit,Math.sqrt(bendLimit(v,v.kind)**2+2*v.brake*Math.max(0,dist-5)))
  if(!lead){
   if(v.res&&v.res.edge!==v.next)release(m,v,s)
   open=!!v.next&&permitted(m,v,s,dist)
   if(!open&&v.res)release(m,v,s)
   if(open){
    nl=v.res?v.res.l:exitLane(m,v,s)
    if(nl>=0){
     let front=m.lanes[v.next.id][nl].at(-1)
     if(front){gap=Math.min(gap,dist+arc(v.kind)+front.x-front.length);dv=old-front.speed}
    }
    if(nl>=0&&!v.res&&dist<Math.max(4,old*old/10+old*(m.mode>=2&&!m.localBooking?(m.reserveTime??2.4):.35))){
     v.res={l:nl,edge:v.next};s.claims.push(v);m.reserved[2*v.next.id+nl]=v
    }
    if(nl<0){open=false;if(dist<8)m.blocked+=.1}
   }
   if(!open){gap=dist+v.gap;dv=old}
   if(!v.res&&!s.yellow&&s.phase!==4&&dist<16&&open)limit=Math.min(limit,Math.max(4,Math.sqrt(8*dist)))
   v.advice=null
   if(m.nav?.advice&&v.share&&dist>18&&!v.res&&!v.box){
    const k=turn(e,v.next)
    const wait=s.clear&&s.pending===k?s.clear+1:!open&&s.phase!==k?Math.max(1,6-s.age)+5+Math.min(7,(s.scores[s.phase]||0)*.45):0
    if(wait>0&&dist/v.max<wait+2){
     v.advice=clamp(dist/(wait+1),4,v.max)
     // Ease down gradually even when the estimated service window moves.
     limit=Math.min(limit,Math.max(v.advice,old*.91))
     if(!v.warm)m.advised+=.1
    }
   }
  }
 }
 const desired=v.gap+Math.max(0,old*v.head+old*dv/(2*Math.sqrt(v.acc*v.brake)))
 let ratio=old/limit
 let a=v.acc*(1-ratio**4-(desired/Math.max(.01,gap))**2)
 a=clamp(a,-7,v.acc)
 if(old<.18&&a<.14){v.stuck=true;v.react=0}
 if(v.stuck&&a>.14){
  if(!v.react)v.react=m.clock+Math.round((v.reaction*REACTION+v.hesitate)*10)
  if(m.clock<v.react)a=Math.min(0,a)
  else{v.stuck=false;v.react=0}
 }
 let speed=Math.max(0,old+a*.1),dx=(speed+old)*.05
 if(!end&&!v.box&&!v.res&&dist<45){
  let bound=Math.sqrt(2*6*Math.max(0,dist))
  speed=Math.min(speed,Math.max(0,old-.7,bound-.6))
  dx=(speed+old)*.05
 }
 let cap=lead?Math.max(0,gap-.15):!open?Math.max(0,dist):Infinity
 if(dx>cap){dx=cap;speed=Math.min(speed,10*cap);m.caps++}
 if(!v.warm){
  // Longitudinal surrogate only. Count episodes, not successive 100 ms samples.
  const near=lead&&dv>0&&gap/dv<1.5&&old>1
  if(near&&!v.near)m.closeCalls++
  v.near=!!near
  m.jerk+=Math.abs((speed-old)*10-v.accel)*10;m.samples++
 }
 v.accel=(speed-old)*10;v.x+=dx;v.speed=speed
 if(!v.warm){
  if(old>=.5&&speed<.5)m.stops++
  if(v.accel< -3&&!(v.hard))m.brakes++
  v.hard=v.accel< -3
  m.peakBrake=Math.max(m.peakBrake,-v.accel);m.peakAccel=Math.max(m.peakAccel,v.accel)
  m.fuel+=(.00024+.000052*speed+.00013*Math.max(0,v.accel))*.1
 }
 if(speed<.5){if(dist<45)v.queuedAtLine=true;v.held++;v.delay+=.1;v.still+=.1;if(!v.warm){m.stopped+=.1;m.maxWait=Math.max(m.maxWait,v.still)}}else v.still=0
 if(m.nav&&v.next&&dist<9)observe(m,v)
 if(v.x<e.len||!open)return false
 if(end){
  v.finished=m.clock
  if(!v.warm){
   let time=(m.clock-v.born)/10,free=freeTrip(m.net,v),loss=Math.max(0,time-free)
   m.done++;m.times.push(time);m.freeSum+=free;m.losses.push(loss);m.delay+=loss;m.pdelay+=loss*v.pax
   if(v.med)m.medTimes.push(+time.toFixed(1))
  }
 }else{
  if(v.res)release(m,v,s)
  const id=e.id*2+v.l,last=m.lastRelease[id]
  if(last&&last.serial===s.serial&&last.queued&&v.held>0)m.discharge.push((m.clock-last.time)/10)
  if(v.queuedAtLine){
   m.queuedThrough++
   if(last?.line&&last.serial===s.serial&&m.clock-last.time<=100)m.queueGaps.push((m.clock-last.time)/10)
  }
  m.lastRelease[id]={serial:s.serial,time:m.clock,queued:v.held>0,line:!!v.queuedAtLine}
  v.queuedAtLine=false
  m.through++;if(v.held>0)m.releases++
  if(v.kind<0)m.lefts[+(s.phase===e.axis)]++
  v.box={from:e,l:v.l,kind:v.kind,s,length:arc(v.kind)};s.box.push(v)
  v.x-=e.len+v.box.length;v.e=v.next;v.l=nl;v.next=m.routes[v.e.b][v.b];v.kind=direction(v.e,v.next)
  v.signal=-1;v.stopGrant=null;v.held=0;m.lanes[v.e.id][nl].push(v)
 }
 return true
}
let REACTION=.65
const freeCache=new Map()
function freeTrip(net,v){
 const path=net.path(v.a,v.b,net.paths)
 let key=v.max+':'+v.acc+':'+v.brake+':'+path.map((e,j)=>e.len+','+direction(e,path[j+1])).join('/')
 if(freeCache.has(key))return freeCache.get(key)
 let x=0,speed=0,ticks=0,last=0
 for(let i=0;i<path.length;i++){
  let e=path[i],kind=direction(e,path[i+1])
  while(x<e.len){
   let limit=x<v.length&&i?bendLimit(v,last):v.max
   if(kind&&e.len-x<95)limit=Math.min(limit,Math.sqrt(bendLimit(v,kind)**2+2*v.brake*Math.max(0,e.len-x-5)))
   let u=Math.max(0,speed+clamp(v.acc*(1-(speed/limit)**4),-7,v.acc)*.1)
   x+=(u+speed)*.05;speed=u;ticks++
  }
  x-=e.len+arc(kind);last=kind
 }
 if(freeCache.size>50000)freeCache.clear()
 freeCache.set(key,ticks/10);return ticks/10
}
function warm(m,rows){
 m.warming=true;m.t=-rows.length
 for(let r of rows)m.step(r)
 m.warming=false
 for(let k of ['changes','redHolds','pedHolds','blocked','releases','through','yellowGo','yellowStop','caps'])m[k]=0
 m.queueGaps=[];m.queuedThrough=0;m.discharge=[];m.lefts=[0,0]
 if(m.nav){for(let s of m.sig){s.archive=[];s.flow.fill(0)}m.nav.error=0;m.nav.n=0}
 return m
}
