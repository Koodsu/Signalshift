const records=gpsData.trim().split('\n').slice(1).map(r=>r.split(',').map(Number))
function endFrame(){
 const g=studio.getContext('2d'),mint='#65f0cb',low='#acc6db'
 g.fillStyle='#0f2439';g.fillRect(0,0,1920,1080)
 function label(x,y,words,size,color='white'){g.font='600 '+size+'px system-ui';g.fillStyle=color;g.fillText(words,x,y)}
 label(100,105,'Signalshift   /   Simulator   ·   144,284 trips per policy',36,mint)
 label(100,241,'How did the route-aware system perform?',62)
 label(100,310,'50% GPS + advance reservations vs. detection   /   200 paired simulations',34,low)
 let diff=(scenario,col)=>{
  let group=records.filter(x=>x[1]<1000&&!x[32]&&(scenario===4||x[0]===scenario)),sum=(xs)=>xs.reduce((a,r)=>a+r[col],0)
  return change(sum(group.filter(x=>x[4]===4&&x[5]===50)),sum(group.filter(x=>x[4]===1)))
 }
 for(let [k,name] of ['Morning rush','Balanced traffic','Stadium exit','Light traffic','All patterns'].entries()){
  let y=498+k*100
  g.fillStyle='#294257';g.fillRect(100,y-65,1700,2)
  label(100,y,name,41)
  for(let [i,col] of [11,13,18].entries()){
   let x=[745,1110,1440][i],value=diff(k,col)
   if(!k)label(x,406,['Travel delay','Stops','Hard brakes'][i],33,low)
   label(x,y,value,44,value.startsWith('-')?mint:'#ffb079')
  }
 }
 const loss=mode=>records.reduce((a,r)=>a+(r[1]<1000&&!r[32]&&r[4]===mode?r[11]:0),0)
 label(100,995,'Delay vs coordinated   ·   '+(100*(loss(4)/loss(2)-1)).toFixed(2)+'%     /     Pedestrian wait vs detection   ·   '+diff(4,15),32,low)
}
