// Navigation messages are generated on the simulated vehicle. Only the delivery
// queue and detector counts reach the controller. IDs are per-trip simulation keys.
function connected(v,rate,seed){
 let h=Math.imul(v.id^Math.imul(seed,0x45d9f3b),0x9e3779b1)>>>0
 h=Math.imul(h^(h>>>16),0x85ebca6b)>>>0
 return !v.med && (h>>>0)/4294967296<rate
}
function setupGPS(m,rate=.5,seed=42,noise=3,lag=1,advice=false){
 m.nav={rate,seed,noise,lag,advice,random:rng(seed+194),sent:0,received:0,shared:0,pipe:[],active:[],observed:0,sampled:0,error:0,n:0,stopEvents:0,previous:[],cal:1}
 for(let s of m.sig)Object.assign(s,{inbox:new Map(),bins:new Float32Array(18),pred:[],actual:0,seen:0,localShare:0,archive:[],flow:[0,0,0,0],heard:0})
 return m
}
function etaPacket(m,v){
 const n=m.nav
 let e=v.e,next=v.next,eta=0
 const id=v.warm?-v.id:v.id
 n.pipe.push({reset:true,id,issued:m.t,delivery:m.t+n.lag})
 for(let h=0;h<8&&next;h++){
  let length=h?e.len:e.len-v.x
  eta+=h?length/v.max+2:length/Math.max(.62*v.max,v.speed)+(v.speed<3?1.5:0)
  if(eta>90)break
  let turnPhase=turn(e,next),cross=e.dx*next.dy-e.dy*next.dx
  let uncertainty=n.noise*(1+h*.35)
  // Drift between the planned path and the eventual turn. A later packet supersedes it.
  if(h&&n.random()<.035){turnPhase=(turnPhase+1)%2;uncertainty+=7;cross=0}
  n.pipe.push({id,j:e.b,edge:e.id,p:turnPhase,move:cross<-.45?'Left':cross>.45?'Right':'Through',
   due:m.t+Math.max(0,Math.round(eta+(n.random()*2-1)*uncertainty)),issued:m.t,
   delivery:m.t+n.lag,uncertainty,h})
  n.sent++
  e=next;next=m.routes[e.b][v.b]
 }
}
function gpsForecast(m){
 const n=m.nav,t=m.t
 for(let v of m.cars){
  if(v.share===undefined){v.share=connected(v,n.rate,n.seed);if(v.share)n.shared++}
  if(v.share&&v.next&&(v.id+t)%3===0&&v.e.len-v.x>6)etaPacket(m,v)
  if(v.med&&v.next){
   let e=v.e,next=v.next,eta=(e.len-v.x)/Math.max(5,v.speed)
   while(next&&eta<32){let s=m.sig[e.b];s.eta=Math.ceil(eta);s.em=turn(e,next);e=next;eta+=e.len/13;next=m.routes[e.b][v.b]}
  }
 }
 n.active=[]
 while(n.pipe.length&&n.pipe[0].delivery<=t){
  let msg=n.pipe.shift(),s=m.sig[msg.j]
  if(msg.reset){
   for(const node of m.sig)node.inbox.delete(msg.id)
   continue
  }
  if(s.lastSeen?.get(msg.id)>=msg.issued)continue
  s.inbox.set(msg.id,msg);n.received++;s.heard++;n.active.push(msg)
 }
 n.cover=(n.sampled+2)/(n.observed+4)
 for(let s of m.sig){
  s.pred=[];s.bins.fill(0)
  let share=(s.localShare+18*n.cover)/(s.seen+18)
  s.share=share
  for(let [id,msg] of s.inbox){
   let dt=msg.due-t
   if(t-msg.issued>n.lag+6||dt< -4){s.inbox.delete(id);continue}
   let confidence=Math.exp(-.17*Math.max(0,t-msg.issued-1))/(1+(msg.uncertainty+n.lag+Math.max(0,dt)*.09)/10)
   let weight=clamp(n.cal/Math.max(.16,share),.75,4)*confidence
   if(dt<90){
    s.pred.push({msg,dt:Math.max(0,dt),weight})
    s.future[msg.p]+=weight
    s.bins[Math.max(0,Math.floor(dt/5))]+=weight
   }
  }
  // Short history supplies an unreported-flow prior. Never count a ping twice.
  let prior=s.flow.reduce((a,b)=>a+b,0)/Math.max(30,t-1)*5
  for(let k=0;k<18;k++){
   let reliability=s.pred.length?Math.max(.12,.85-k*.055):0
   s.bins[k]=reliability*s.bins[k]+(1-reliability)*prior
  }
  if((t-1)%10===0)s.issued=s.bins[0]+s.bins[1]
  }
}
function closeForecast(m){
 const n=m.nav,t=m.t
 if(t%10===0){
  let obs=0,est=0
  for(let s of m.sig){
   s.archive.push([t,s.issued,s.actual])
   n.error+=Math.abs(s.issued-s.actual);n.n++
   obs+=s.actual;est+=s.issued;s.actual=0
  }
  n.cal=clamp(n.cal*.86+.14*(obs+5)/(est+5),.65,1.65)
 }
}
function observe(m,v){
 let n=m.nav,s=m.sig[v.e.b]
 if(!v.next||v.e.len-v.x>6||v.observed===v.e.id)return
 v.observed=v.e.id;s.actual++;s.seen++;s.flow[turn(v.e,v.next)]++;n.observed++
 const id=v.warm?-v.id:v.id;s.inbox.delete(id);(s.lastSeen??=new Map()).set(id,m.t)
 if(v.share){n.sampled++;s.localShare++}
}

function navigationActive(m,s){return m.nav.rate>0&&s.pred.length>0}
