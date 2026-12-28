// Generate the same routes and one-second signal traces for open-loop SUMO replay.
const {Sim,Network,minneapolis,demand,setupGPS,policy}=require('./lib.cjs')
const net=new Network(minneapolis(8)),cases=[]
for(const seed of [13101,13102,13103]){
 const rows=demand(net,seed,0,.5).slice(0,240)
 const trips=rows.flatMap((r,t)=>r.cars.map(v=>[t,net.path(v.a,v.b,net.paths).map(e=>e.id)]))
 for(const mode of [1,2,4]){
  const m=new Sim(net,mode,policy,false,seed),signals=net.p.map(()=>[])
  if(mode===4)setupGPS(m,.5,seed)
  for(let t=0;t<1000;t++){
   m.step(rows[t]||{cars:[],walks:[]})
   m.sig.forEach((s,i)=>signals[i].push(s.yellow?s.phase+10:s.clear?4:s.phase))
  }
  if(m.done!==trips.length)throw Error('Incomplete run')
  cases.push({seed,mode,trips,signals,mean:m.times.reduce((a,b)=>a+b,0)/m.done})
 }
}
console.log(JSON.stringify({points:net.p.map(([x,y])=>[x/.74,-y/.74]),edges:net.edges.map(e=>[e.a,e.b,e.axis]),cases}))
