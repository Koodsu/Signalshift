const assert=require('node:assert/strict')
const {Sim,Network,grid,demand,warm,plans,setupGPS,profile,freeTrip,policy}=require('./lib.cjs')
const net=new Network(grid()),blank={cars:[],walks:[]}
function car(id,a,b){return profile({id,a,b,pax:1,max:13,acc:2.5},42)}
// Empty, single-link trip. The reference integration must match measured motion.
let s=new Sim(net,1),one=car(1,0,1)
s.step({cars:[one],walks:[]})
while(!s.done&&s.t<80)s.step(blank)
assert.equal(s.done,1);assert.equal(s.times[0],freeTrip(net,one))
for(let n of [5,7,9]){
 let g=new Network(grid(n)),rows=demand(g,42,0,.5),pre=demand(g,928,0,.5).slice(0,60)
 let m=warm(new Sim(g,1,policy,false,42,plans[1]),pre)
 let matched=warm(new Sim(g,2,policy,false,42,plans[1]),pre)
 let gps=warm(setupGPS(new Sim(g,4,policy,false,42,plans[1]),0,42),pre)
 let styles=new Set(),trucks=0,buses=0,red=false,yellow=false,box=false,walk=false,wait=false,slow=false
 for(let r of rows.slice(0,n===5?600:95)){
  for(let v of r.cars){styles.add(v.style);trucks+=+v.truck;buses+=+v.bus}
  m.step(r);matched.step(r);gps.step(r)
  assert.equal(matched.done,gps.done);assert.equal(matched.delay,gps.delay);assert.equal(matched.brakes,gps.brakes)
  for(let j of m.sig){
   if(j.yellow)yellow=true
   if(j.clear&&!j.yellow)red=true
   if(j.box.length)box=true
   if(j.crossing.length)walk=true
   assert(!j.crossing.length||!j.box.length)
  }
  if(m.cars.some(v=>v.react>m.clock))wait=true
  if(m.cars.some(v=>v.accel< -1))slow=true
 }
 assert.equal(styles.size,4);assert(trucks&&buses&&red&&yellow&&box&&walk&&wait&&slow)
 if(n===5){
  assert(m.lefts.every(x=>x>0)&&m.changes>0&&m.releases>0)
  while(m.done<m.count&&m.t<5400)m.step(blank)
  assert.equal(m.done,m.count)
  assert(Math.abs(m.times.reduce((a,b)=>a+b)-m.freeSum-m.delay)<.01)
  console.log('Seed 42 detection',m.count,m.delay/m.done,m.stopped/m.done,m.freeSum/m.done,m.lefts,m.changes,m.releases)
 }
 console.log(n*n,'intersections passed')
}
let out=new Sim(net,1)
for(let t=0;t<80;t++)out.step(t?blank:{cars:[car(2,10,12)],walks:[]},false,{i:11,type:'out'})
assert.equal(out.done,1)
console.log('Outage stop and restart passed')
