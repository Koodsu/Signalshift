// Per-phase pressure and predicted access to the stop line. All choices still
// pass through v0.7's unchanged movement, amber and intersection interlocks.
function adaptive(m,i,fault){
 const s=m.sig[i],p0=s.phase, cfg=m.cfg||(m.train?[1.15,1.25,10,1,1]:[1.4,.95,7,.35,1])
 const score=[0,0,0,0,0],requests=[0,0,0,0,s.ped.length],urgent=[0,0,0,0,0],horizon=[99,99,99,99,99]
 let stopped=0,cost=0,depth=0,risk=0
 for(const e of m.net.inc[i])for(const lane of m.lanes[e.id]){
  if(!lane.length)continue
  const v=lane[0],n=v.next
  for(const u of lane){
   if(!u.next)continue
   if(u.speed<.5)stopped++
   cost+=(1-Math.min(1,u.speed/u.max))*(u.bus?1.6:1)
  }
  if(!n||m.block===n.id)continue
  const dist=e.len-v.x,eta=dist/Math.max(v.speed,6)
  const out=m.lanes[n.id]
  let open=m.space(n,0)||m.space(n,1)
  if(!open&&!out.some(l=>l.length&&l.at(-1).speed>2))continue
  let phase=turn(e,n)
  if(phase===s.phase&&!v.res&&v.speed>4){
   const stopping=v.speed*v.reaction+v.speed*v.speed/(2*v.brake)
   if(dist<stopping+v.speed&&dist>v.speed*2.5)risk+=1+Math.max(0,stopping-dist)/10
  }
  if(phase>=2&&cfg[4]){
   // A shared through phase serves a left-turner too if a gap is available.
   let conflict=false
   for(const op of m.net.inc[i])if(e.dx*op.dx+e.dy*op.dy<-.65){
    for(const l of m.lanes[op.id]){
     let u=l[0]
     if(u&&u.kind>=0&&(op.len-u.x)/Math.max(4,u.speed)<v.accept+Math.min(eta,3))conflict=true
    }
   }
   if(!conflict&&s.phase!==phase)phase=e.axis
  }
  const count=lane.length,fill=(out[0].length+out[1].length)*7/(2*n.len)
  if(dist<=38&&open)requests[phase]++
  if(eta<3.2)urgent[phase]++
  horizon[phase]=Math.min(horizon[phase],eta)
  let pressure=(eta<3?3:eta<6?2.4:eta<10?1.7:.74)+Math.min(4,v.still*.23)
  // Count vehicles behind a turning head; serving it unblocks the whole lane.
  pressure+=Math.min(9,count-1)*cfg[0]+(v.bus?.7:0)
  score[phase]+=pressure*clamp(1-.8*fill,.23,1)*(open?1:.78)
  depth=Math.max(depth,count)
 }
 score[4]=s.ped.length?2.8+Math.min(4,s.ped.length-1):0
 for(let k=0;k<5;k++){
  s.wait[k]=requests[k]&&(s.phase!==k||s.clear)?s.wait[k]+1:0
  if(requests[k])score[k]+=(k===4?.47:.14)*s.wait[k]
 }
 // Common sensing for coordinated, Q and route-aware. No future routes exposed.
 for(let k=0;k<4;k++)score[k]+=Math.min(1.8,1.3*s.wave[k])*cfg[3]
 if(m.mode===4&&!m.noReports){
  // Compare the next service window with the cost of missing a downstream wave.
  const wave=[0,0,0,0]
  for(const {msg,dt,weight} of s.pred){
   if(dt>42)continue
   let k=msg.p
   if(k>=2&&!score[k]&&score[k-2])k-=2
   const start=k===s.phase?0:s.clear||5
   const timing=dt<start?.32:Math.exp(-Math.abs(dt-start-5)/8)
   wave[k]+=timing*(msg.h?1:.22)*Math.min(2.2,weight)
  }
  for(let k=0;k<4;k++)score[k]+=Math.min(2.8,wave[k]*(m.influence??.55))
 }
 s.stops=stopped;s.scores=score;s.forecast=s.future.reduce((x,y)=>x+y,0)
 if(m.train&&s.learn){
  let q=s.learn
  q.reward-=q.discount*(cost+1.5*s.ped.length+.08*stopped);q.discount*=.93
 }
 if(transition(m,s))return
 let p=s.phase,a=p,why='Minimum green'
 if(fault?.i===i){
  if(fault.type==='out'){s.reason='Signal out · stop control';return}
  a=timed(m,s,i);why='Sensor offline · timer'
 }else if(s.age>=(p===4?6:5)){
  let oldest=s.wait.indexOf(Math.max(...s.wait))
  let other=0,best=-1
  for(let k=0;k<5;k++)if(k!==p&&score[k]>other){other=score[k];best=k}
  if(s.wait[oldest]>=26){a=oldest;why='Long wait override'}
  else if(s.em>=0&&s.eta<=14){a=s.em;why='Ambulance approach'}
  else if(s.wait[4]>=cfg[2]){a=4;why='Walk deadline'}
  else if(best>=0){
   let advantage=other-score[p]
   let threshold=(p===4||score[p]===0?0:cfg[1])+(urgent[p]?2.3:0)
   if(depth>=4&&p!==4&&score[p]>3&&s.age<16)threshold+=3
   if(s.age>=22&&requests[best])threshold=-Infinity
   if(m.mode===3){
    // A semi-Markov Q learner chooses hold, serve the leading request, or
    // serve the longest waiting request. Discount includes clearance time.
    const choices=[p,best]
    if(s.wait[oldest]>0&&oldest!==best)choices.push(oldest)
    const state=[p===4?2:urgent[p]?1:0,score[p]===0?0:score[p]<3?1:2,
     advantage< -2?0:advantage<0?1:advantage<2?2:advantage<5?3:4,
     best===4?2:urgent[best]?1:0,depth>=4?1:0,s.wait[oldest]>=8?1:0,choices.length].join('')
    let q=m.q[state]
    if(!q&&m.train)q=m.q[state]={a:[0,0,0],n:[0,0,0]}
    const rule=+(advantage>threshold)
    let act=rule
    if(q){
     let max=0
     for(let j=1;j<choices.length;j++)if(q.a[j]>q.a[max])max=j
     if(m.train&&s.learn){
      const r=s.learn,slot=r.q,j=r.act
      const alpha=Math.max(.025,.42/Math.pow(++slot.n[j],.31))
      slot.a[j]+=alpha*(r.reward+r.discount*q.a[max]-slot.a[j])
     }
     if(m.train)act=m.random()<m.explore?Math.floor(m.random()*choices.length):max
     else if(!m.noLearn&&q.n[max]>=12&&q.n[rule]>=8&&q.a[max]-q.a[rule]>(m.margin??.65)){
      // Keep the pressure decision for clear winners and empty approaches.
      if(score[p]>0&&Math.abs(advantage-threshold)<2.5&&p!==4&&best!==4&&s.age<18&&s.wait[oldest]<14)act=max
     }
     if(m.train)s.learn={act,q,reward:0,discount:1}
    }
    if(s.age>=22&&requests[best])act=1
    a=choices[act];why=(act!==rule?'Learned · ':'Pressure · ')+(act===2?'oldest request':act?'release queue':'extend green')
    if(!m.train){m.decisions=(m.decisions||0)+1;if(act!==rule)m.overrides=(m.overrides||0)+1}
   }else{
    if(advantage>threshold)a=best
    why=a===p?'Finish discharging':a===4?'Serve crossing':depth>=4?'Release bottleneck':m.mode===4?'Forecast and local demand':'Approach pressure'
   }
  }else why='No conflicting demand'
 }
 if(a!==p&&!fault&&p!==4&&s.em<0&&s.age<22&&Math.max(...s.wait)<26&&s.wait[4]<10){
  const penalty=(m.guard??1)*(risk*3+(urgent[p]?1.1:0)+.35)
  if(penalty>0&&(risk&&s.age<16||score[a]-score[p]<penalty&&score[p]>0&&s.wait[4]<7)){
   a=p;why=risk?'Allow braking distance':'Avoid early change'
   if(!m.warming)m.holds++
  }
 }
 s.reason=why
 if(a!==p)beginChange(s,a)
}
