let rate=.5,noise=3,lag=1,advice=false
function drawGPS(g,m,w){
 const s=m.sig[focus],dest=net.p[focus]
 for(let {msg,dt} of s.pred.slice(0,12)){
  let v=m.cars.find(v=>(v.warm?-v.id:v.id)===msg.id)
  if(!v)continue
  let [x,y]=loc(v),[a,b]=dest,u=((t+acc-msg.issued)%3)/3
  let cx=(a+x)/2+(b-y)*.22,cy=(b+y)/2-(a-x)*.22
  g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(cx,cy,a,b)
  g.strokeStyle='#4ff8e092';g.lineWidth=1.6;g.stroke()
  dot(g,(1-u)**2*x+2*u*(1-u)*cx+u*u*a,(1-u)**2*y+2*u*(1-u)*cy+u*u*b,3,'#8afff0')
  dot(g,x,y,4,'#35f3dc')
  let e=net.edges[msg.edge],p=xy(e,clamp(e.len-10*dt,0,e.len),1)
  dot(g,...p,5*w,'#6df8da66')
 }
 let [x,y]=dest
 g.strokeStyle='#47ead0';g.lineWidth=2;g.beginPath();g.arc(x,y,22*w+3*acc,0,Math.PI*2);g.stroke()
 g.fillStyle='#92ffe9';g.font='bold 13px system-ui';if(zoom<1.5)g.fillText('J'+(focus+1),x-11,y+5)
}
function plot(id,data,labels,bars){
 const el=$(id),w=el.clientWidth,h=el.clientHeight,g=el.getContext('2d')
 el.width=w*2;el.height=h*2;g.scale(2,2)
 const max=Math.max(2,Math.ceil(Math.max(0,...data.flat()))),dx=(w-32)/Math.max(1,data[0].length),Y=x=>h-21-(h-34)*x/max
 g.font='12px system-ui'
 for(let x of [0,max/2,max]){
  g.fillStyle='#e3ebef';g.fillRect(26,Y(x),w-32,1);g.fillStyle='#546b7d';g.fillText(x,0,Y(x)+3)
 }
 labels.forEach((a,i)=>{g.textAlign=i===0?'left':i===labels.length-1?'right':'center';g.fillText(a,26+i*(w-32)/(labels.length-1),h-3)})
 data.forEach((d,i)=>{
  g.fillStyle=g.strokeStyle=i?'#366be4':'#00a485';g.lineWidth=2.3;g.beginPath()
  d.forEach((v,j)=>{let x=26+j*dx;if(bars)g.fillRect(x+1,Y(v),dx-3,Y(0)-Y(v));else if(!j)g.moveTo(x,Y(v));else g.lineTo(x,Y(v))})
  g.stroke()
 })
}
function change(a,b){
 if(!b)return '—'
 let v=100*(a/b-1)
 return (v>0?'+':'')+v.toFixed(1)+'%'
}
function dashboard(){
 let m=models[4],n=m.nav,s=m.sig[focus],base=models[visible[0]]
 const candidate=models[visible[1]],a=candidate.sig[focus],gps=candidate.mode===4
 $('alternate').hidden=gps;$('gpsBox').hidden=!gps;$('rate').disabled=!gps
 if(!gps){
  const peak=Math.max(1,...a.scores)
  $('alternate').innerHTML='<h2>Junction '+(focus+1)+'</h2><p>Select a junction on either map.</p><h3>Phase scores</h3>'+phases.map((name,i)=>'<p>'+name+' · <b>'+(a.scores[i]||0).toFixed(1)+'</b><progress max="'+peak+'" value="'+(a.scores[i]||0)+'"></progress></p>').join('')+'<div class="decision"><small>Signal decision</small><b>'+phaseName(a)+'</b>'+a.reason+'</div><p>'+(candidate.mode===3?(candidate.overrides||0)+' learned changes across '+(candidate.decisions||0)+' network decisions':candidate.mode===0?'The fixed schedule ignores these scores.':'The controller weighs approaching vehicles and downstream space.')+'</p>'
 }
 $('junction').textContent='Junction '+(focus+1)
 $('sense').textContent='Select a junction to see its forecast.'
 $('next30').textContent=s.bins.slice(0,6).reduce((a,b)=>a+b,0).toFixed(1)
 $('pings').textContent=s.pred.length
 $('trust').textContent=n.observed?Math.round(s.share*100)+'%':'—'
 $('received').textContent=s.heard.toLocaleString()+' received'
 $('inbox').innerHTML=s.pred.slice().sort((a,b)=>a.dt-b.dt).slice(0,4).map(({msg:r,dt})=>{
  let e=net.edges[r.edge],dir=e.axis?(e.dy>0?'South':'North'):(e.dx>0?'East':'West')
  return '<div><span>'+dir+'bound</span>'+r.move+'<b>'+dt+'s ±'+Math.round(r.uncertainty)+'s</b></div>'
 }).join('')||'<p>'+(rate?'No active reports. The detector is watching the stop line.':'GPS off. The detector is watching the stop line.')+'</p>'
 $('decision').textContent=fault?.i===focus&&fault.type==='out'?'Stop control':phaseName(s)
 $('why').textContent=(s.reason||'Initial green')+' · '+s.stops+' stopped'
 plot('future',[[...s.bins]],['Now','30s','60s','90s'],true)
 let hist=s.archive.slice(-30),err=hist.reduce((a,v)=>a+Math.abs(v[1]-v[2]),0)
 $('checked').textContent='GPS · J'+(focus+1)+' · Predicted vs actual'
 plot('past',[hist.map(r=>r[1]),hist.map(r=>r[2])],[stamp(Math.max(0,Math.floor(t/10)*10-300)),stamp(Math.floor(t/10)*10)],false)
 $('accuracy').innerHTML='<b style="color:#007462">Predicted</b> / <b style="color:#315ed2">Observed</b> · '+(hist.length?'Mean absolute error '+(err/hist.length).toFixed(2)+' vehicles per window':'Waiting for a full 10 seconds')
 m=candidate
 $('delta').innerHTML=['Vehicle delay','Stops','Passenger delay','Pedestrian delay'].map((name,k)=>{
  let a=['delay','stops','pdelay','walkDelay'][k]
  let x=a==='delay'?average(m):m[a],y=a==='delay'?average(base):base[a];return '<div>'+name+'<b class="'+(x<=y?'gain':'loss')+'">'+change(x,y)+'</b></div>'
 }).join('')
}
$('rate').oninput=e=>{
 const pct=e.target.value+'%'
 $('readout').textContent=pct
 e.target.setAttribute('aria-valuetext',pct)
}
$('rate').onchange=e=>{
 $('rate').oninput(e)
 rate=Number(e.target.value)/100
 const gps=buildModel(4)
 replayLog.forEach(([road,dispatch,outage],k)=>{
  if(gps.block!==road)gps.setBlock(road)
  gps.step(stream[k]||empty,dispatch,outage)
 })
 if(gps.block!==incident)gps.setBlock(incident)
 models[4]=gps;if(complete&&!drained()&&t<5400){complete=false;running=true}
 update();prev=performance.now()
}
$('nextJ').onclick=()=>{focus=models[4].sig.reduce((a,s,i)=>s.pred.length>models[4].sig[a].pred.length?i:a,0);tour=false;tracking=null;update()}
$('trials').onclick=gpsTrials
function gpsTrials(){
 const titles=['200 matched grids','2,000 short trials','GPS participation','Feature tests','Minneapolis','Full demand','7 × 7 only','Advance booking']
 const notes=[
 '25 or 49 intersections. All controllers face identical demand at 50% load.',
 'Nine intersections, 120 seconds of arrivals, five loads from 35% to 100%. The stadium surge begins at second 105, so only its onset is sampled.',
 'GPS and coordinated use matching sensors. At zero participation the two should agree.',
 'Each row changes one feature of the 50% GPS controller. No reports keeps the detector network active. Late booking reserves exits closer to the stop line. No hold disables the added comfort rule. Noisy reports use 10s of initial uncertainty and 5s lag.',
 'Thirteen mapped signals with inferred links. We scaled hourly freeway counts to 50% and generated synthetic routes. This tests sensitivity to demand, not city performance.',
 'Twelve cases at twice the default demand. Read these as a small stress test.',
 'Forty of the original 200 cases use the larger network.',
 'The early option reserves exit space sooner. Both options keep the same yellow and all-red interlocks. Choose Advance booking in Configure.'
 ]
 modal('Completed experiments','<div class="row"><select id="suite" aria-label="Experiment">'+titles.map(t=>'<option>'+t+'</option>').join('')+'</select><select aria-label="Traffic pattern" id="cut"></select></div><p id="sample"></p><div id="cross"></div><p id="note"></p><p>Negative changes mean less delay, fewer stops or fewer hard brakes compared with vehicle detection. Advanced controllers see more of each lane and reserve exits earlier. Compare GPS with coordinated to isolate the reports. All trials include 60s of warm-up, then drain after arrivals stop.</p><div class="row"><button id="getTrials" class="green">Download trials</button><button id="getCheck">SUMO replay</button><button id="getTune">Fixed timing archive</button></div>')
 function render(){
  const i=$('suite').selectedIndex,j=$('cut').selectedIndex
  const tests=[r=>r[1]<1000,r=>r[40]===120,r=>r[1]>=6401&&r[1]<6500&&r[3]===.5&&r[2]===5,null,r=>r[2]===13,r=>r[3]===1&&r[2]===5,r=>r[2]===7,r=>r[1]<1000]
  const data=records.filter(r=>(tests[i]||tests[2])(r)&&(!j||r[0]===j-1))
  const sum=(a,k)=>a.reduce((x,r)=>x+r[k],0),ref=data.filter(r=>r[4]===1),key=r=>r[0]+':'+r[1]
  const base=new Map(ref.map(r=>[key(r),r[11]]))
  $('sample').textContent=ref.length.toLocaleString()+' cases · '+sum(ref,9).toLocaleString()+' trips per controller'
  const rows=[[1,0,0],[2,0,0]]
  if([0,6].includes(i))rows.push([3,0,0])
  if(i===2)for(let n of [0,10,25,50,75,100])rows.push([4,n,0,n+'% GPS'])
  else rows.push([4,50,0,'GPS · 50%'])
  if(i===7)rows.push([2,0,6,'Early · coordinated'],[4,50,6,'Early · 50% GPS'])
  if(i===3)for(let [k,label] of ['No reports','Speed advice','No hold','Noisy reports','Late booking'].entries())rows.push([4,50,k+1,label])
  $('cross').innerHTML=table(['Policy','Delay / trip','Delay Δ','Stops Δ','Hard brakes Δ','Walk wait Δ','|Jerk|','Close calls','Wins'],rows.map(([mode,pct,variant,name])=>{
   const a=data.filter(r=>r[4]===mode&&r[5]===pct&&r[32]===variant)
   return [name||modes[mode],fmt(sum(a,11)/sum(a,9)),...[11,13,18,15].map(k=>mode===1?'—':change(sum(a,k),sum(ref,k))),(sum(a,35)/a.length).toFixed(3),sum(a,36),mode===1?'—':a.filter(r=>r[11]<base.get(key(r))).length+' / '+a.length]
  }))
  $('note').textContent=notes[i]+' Wins count cases with less total delay. Jerk is the mean of case averages in m/s³.'
 }
 $('suite').onchange=()=>{
  $('cut').innerHTML=($('suite').selectedIndex===4?['All times','05 AM','08 AM','04 PM','10 PM']:['All patterns','Morning rush','Balanced traffic','Stadium exit','Light traffic']).map(t=>'<option>'+t+'</option>').join('')
  render()
 }
 $('cut').onchange=render;$('suite').onchange()
 $('getTrials').onclick=()=>download('Signalshift-v1.2-trials.csv',gpsData)
 $('getTune').onclick=()=>download('fixed-timing.csv',benchmarkData);$('getCheck').onclick=bench
}
