const fs=require('fs'),{Worker,isMainThread,parentPort,workerData}=require('worker_threads')
const {minneapolis,Sim,Network,grid,demand,warm,setupGPS,plans,policy}=require('./lib.cjs')
const metrics='pattern,seed,size,load,mode,gps,plan,arrivals,exited_at_horizon,finished,drain_s,loss_s,stopped_s,stops,passenger_s,walk_s,free_s,p95_loss,brake_events,peak_brake,peak_accel,headway_s,discharged,blocked_s,amber_go,amber_stop,protected,permissive,walked,changes,clamps,forecast_mae,variant,q_changes,q_decisions,jerk_m_s3,near_episodes,holds,switches,advice_s,duration'
const sum=a=>a.reduce((a,b)=>a+b,0)
function run([sc,seed,n,load,mode,rate,p,variant=0,duration=600]){
 let net=new Network(n===13?minneapolis([5,8,16,22][sc]):grid(n)),stream=demand(net,seed,sc,load).slice(0,duration),pre=demand(net,seed+886,sc,load).slice(0,60)
 let m=new Sim(net,mode,policy,false,seed,plans[p])
 if(variant===6)m.reserveTime=3.8;m.localBooking=variant===5;m.noReports=variant===1;m.guard=variant===3?0:1
 if(mode===4)setupGPS(m,rate/100,seed,variant===4?10:3,variant===4?5:1,variant===2)
 warm(m,pre)
 const check=()=>{
  let active=m.cars.concat(m.queue).filter(v=>!v.warm)
  if(active.length+m.done!==m.count)throw Error('vehicle conservation')
  let on=new Set()
  for(let pair of m.lanes)for(let lane of pair)for(let k=0;k<lane.length;k++){
   let v=lane[k];on.add(v)
   if(k&&lane[k-1].x-lane[k-1].length-v.x<-.01)throw Error('overlap')
  }
  if(on.size!==m.cars.length)throw Error('lane membership')
  for(let s of m.sig)if(s.crossing.length&&s.box.length)throw Error('pedestrian conflict')
 }
 for(let row of stream){m.step(row);if(!(m.t%20))check()}
 let exits=m.done,mae=mode===4?m.nav.error/m.nav.n:''
 while((m.cars.length||m.queue.length||m.sig.some(s=>s.crossing.length+s.ped.length))&&m.t<5400){m.step({cars:[],walks:[]});if(!(m.t%20))check()}
 check()
 let r=[sc,seed,n,load,mode,rate,p,m.count,exits,m.done,m.t-duration,m.delay,m.stopped,m.stops,m.pdelay,m.walkDelay,m.freeSum,m.losses.sort((a,b)=>a-b)[Math.floor(m.done*.95)],m.brakes,m.peakBrake,m.peakAccel,sum(m.discharge)/(m.discharge.length||1),m.releases,m.blocked,m.yellowGo,m.yellowStop,...m.lefts,m.walked,m.changes,m.caps,mae,variant,m.overrides||0,m.decisions||0,m.jerk/Math.max(1,m.samples),m.closeCalls,m.holds,m.switches,m.advised,duration]
 return r.map(x=>typeof x==='number'?+x.toFixed(4):x)
}
if(!isMainThread)parentPort.on('message',a=>{try{parentPort.postMessage(run(a))}catch(e){parentPort.postMessage(['error',a,e.message])}})
else{
 const stage=process.argv[2]||'study',tasks=[],select=require('./selection.json')
 function add(sc,seed,n,load,mode,rate=0,variant=0,duration=600){
  tasks.push([sc,seed,n,load,mode,rate,select[sc],variant,duration])
 }
 if(stage==='comfort'){for(let j=0;j<50;j++)for(let sc=0;sc<4;sc++)for(let m of [2,4])add(sc,701+j,j<40?5:7,.5,m,m===4?50:0,6)}else if(stage==='short'){
  for(let j=0;j<2000;j++){
   let sc=j%4,load=[.35,.5,.65,.85,1][Math.floor(j/4)%5]
   for(let mode of [1,2,4])add(sc,18000+j,3,load,mode,mode===4?50:0,0,120)
  }
 }else if(stage==='study'){
  for(let j=0;j<50;j++)for(let sc=0;sc<4;sc++){
   for(let mode of [1,2,3,4])add(sc,701+j,j<40?5:7,.5,mode,mode===4?50:0)
  }
 }else if(stage==='extra'){
  for(let j=0;j<10;j++)for(let sc=0;sc<4;sc++){
   let seed=6401+j
   for(let mode of [1,2,3,4])add(sc,seed,5,.5,mode,mode===4?50:0)
   for(let rate of [0,10,25,75,100])add(sc,seed,5,.5,4,rate)
   for(let v of [1,2,3,4,5])add(sc,seed,5,.5,4,50,v)
   for(let mode of [1,2,4])add(sc,seed,13,.5,mode,mode===4?50:0)
   if(j<3)for(let mode of [1,2,4])add(sc,seed,5,1,mode,mode===4?50:0)
  }
 }else throw Error('Choose study, short or extra')
 const file=__dirname+'/'+(stage==='study'?'main':stage==='extra'?'variants':stage)+'.csv';fs.writeFileSync(file,metrics+'\n')
 let completed=0,active=Number(process.env.JOBS||6),threads=active
 for(let i=0;i<threads;i++){
  let w=new Worker(__filename)
  function launch(){
   if(tasks.length)w.postMessage(tasks.shift())
   else{
    w.terminate()
   }
  }
  w.on('message',r=>{
   if(r[0]==='error'){console.error(r);process.exit(1)}
   completed++;fs.appendFileSync(file,r.join(',')+'\n')
   if(r[7]!==r[9]||r[10]===4800)console.log('incomplete',r.slice(0,11))
   if(completed%50===0)console.log(completed,new Date())
   launch()
  });launch()
 }
}
