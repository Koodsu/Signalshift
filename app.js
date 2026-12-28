let reserveTime=2.4
let complete=false,pre=[],closeup=false,replayLog=[],toastTimer,incidents=false,ending=false
function flash(s){$('flash').textContent=s;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('flash').textContent='',3600)}
const empty={cars:[],walks:[]}
function drained(){return models.every(m=>!m.cars.length&&!m.queue.length&&!m.sig.some(s=>s.ped.length||s.crossing.length))}
function buildModel(i){
 const m=new Sim(net,i,policy,false,seed,plans[selection[$('scenario').selectedIndex]])
 m.reserveTime=reserveTime
 if(i===4)setupGPS(m,rate,seed,noise,lag,advice)
 return warm(m,pre)
}
function phaseName(s){return s.yellow?'Yellow · '+(s.clear-2)+'s':s.clear?'All red · '+s.clear+'s':phases[s.phase]}
function reset(auto=false){
 $('place').value=String(raw.hour||(raw.n===5?0:-1))
 $('scenario').disabled=!!raw.volume
 $('sourceNote').hidden=!raw.volume
 $('volumeMN').textContent=raw.volume?raw.volume.toLocaleString()+' veh/h × '+level+' demand':''
 complete=false;closeup=false
 pre=demand(net,seed+886,$('scenario').selectedIndex,level).slice(0,60)
 replayLog=[];t=0;acc=0;running=true;demo=auto;tracking=null;incident=-1;fault=null;send=false;events=[];editor=null;focus=Math.floor(net.p.length/2)
 stream=demand(net,seed,$('scenario').selectedIndex,level)
 models=range(5).map(buildModel)
 terrain();cards();update()
}
function block(id){
 incident=id;until=t+60;events.push([t,id<0?'Reopen':'Block '+id]);models.forEach(m=>m.setBlock(id))
}
function tick(){
 if(complete)return
 if(demo&&incidents&&t===150)block(net.main[1]?.id??net.main[0].id)
 if(incident>=0&&t>=until)block(-1)
 if(demo&&incidents&&t===250&&!models.some(m=>m.ambulance&&!m.ambulance.finished))send=true
 if(send)events.push([t,'Ambulance'])
 replayLog.push([incident,send,fault]);models.forEach(m=>m.step(stream[t]||empty,send,fault))
 t++;send=false
 if(t===600){models.forEach(m=>m.at600=m.done);if(fault){fault=null;events.push([t,'Restore signals for drain'])}}
 if(t>=600&&(drained()||t>=5400)){complete=true;running=false;acc=1}
}
function update(){
 $('clock').textContent=stamp(t);$('progress').style.width=Math.min(100,t/6)+'%'
 $('play').textContent=complete?'Replay':running?'Pause':'Resume'
 $('status').textContent=complete?(drained()?'COMPLETE':'DRAIN LIMIT'):!running?'PAUSED':t>=600?'CLEARING':demo?'DEMO':'LIVE'
 $('caption').textContent=(raw.volume?raw.name+' · ':'')+net.p.length+' junctions · '+net.edges.length+' directed roads · '+Math.round(level*100)+'% demand · Seed '+seed+' · 0.1s physics'
 $('duration').textContent=t>=600?'· Arrivals ended':'/ 10:00';$('step').disabled=complete;$('medic').disabled=t>=600||send||models.some(m=>m.ambulance&&!m.ambulance.finished)
 $('block').textContent=incident>=0?'Reopen · '+(until-t)+'s':'Block road'
 $('block').disabled=t>=600
 $('repair').hidden=!fault
 $('hint').textContent=demo&&!incidents?'Matched replay · No scheduled incidents':demo?(t<150?'02:30 · Scheduled closure':t<210?'Eastbound detour active':t<250?'04:10 · Ambulance dispatch':t<600?'Watch the blue route':'Demo complete'):['Choose a junction on any map.','Select a car or bus to follow it.','Select a lane to close it for 60 seconds.','Select a junction for timed fallback.','Select a junction for stop control.',editor===null?'Choose the first endpoint. Edits restart the run.':'Choose another endpoint to toggle a street.'][$('tool').selectedIndex]
 $('heat').classList.toggle('selected',heat);$('tour').classList.toggle('selected',tour)
 let best=Math.min(...visible.map(i=>average(models[i])))
 for(let i of visible){
  let m=models[i],v=m.ambulance
  $('d'+i).textContent=m.done?fmt(average(m)):'—';$('w'+i).textContent=m.count?fmt(m.stopped/(m.count||1)):'—';$('e'+i).textContent=m.done.toLocaleString()
  $('badge'+i).textContent=average(m)===best&&models[visible[0]].delay!==models[visible[1]].delay&&t>30?'Less delay':''
  $('f'+i).innerHTML=`<span>${m.waiting} waiting · ${m.queue.length} outside</span><span class="push">${v?(v.finished?'Arrived in ':'Ambulance · ')+((v.finished||m.clock)-v.born)/10+'s':m.walked+' walkers served'}</span>`
 }
 let pct=models[visible[0]].delay?100*(1-average(models[visible[1]])/average(models[visible[0]])):0
 $('summary').textContent=t>30?Math.abs(pct).toFixed(1)+'% '+(pct>=0?'less':'more')+' mean delay':''
 $('meta').textContent=models[0].count+' vehicles · '+models[0].people+' passengers and drivers · Synthetic demand'
 $('inspectTitle').textContent=tracking!==null?'Vehicle '+tracking:'Junction '+(focus+1)
 $('inspector').innerHTML=visible.map(i=>{
  let m=models[i],s=m.sig[focus],v=m.cars.find(v=>!v.warm&&v.id===tracking)
  return '<div><b>'+modes[i]+'</b> · '+(tracking!==null?(v?(v.bus?'Bus':'Car')+' to J'+(v.b+1)+' · '+Math.round(v.speed*3.6)+' km/h · '+v.delay.toFixed(1)+'s stopped'+(v.advice?' · Suggested '+Math.round(v.advice*3.6)+' km/h':''):m.queue.some(v=>!v.warm&&v.id===tracking)?'Waiting to enter':'Trip complete'):(fault?.i===focus&&fault.type==='out'?'Stop control':phaseName(s))+'<br>'+s.reason+' · '+s.stops+' stopped'+(i>=2?' · forecast '+s.forecast.toFixed(1):''))+'</div>'
 }).join('')
 $('volume').value=String(level);let driver=models[visible[1]].cars.find(v=>!v.warm&&v.id===tracking)
 $('telemetry').textContent=driver?[driver.style,driver.truck?'Truck':driver.bus?'Bus':driver.med?'Ambulance':'Car',driver.length.toFixed(1)+' m',Math.round(driver.speed*3.6)+' km/h',driver.accel.toFixed(1)+' m/s²',driver.react>models[visible[1]].clock?'Reacting':driver.box?'Crossing':'Approach'].join(' · '):'60s warm-up · Amber, clearance and crossing conflicts enabled'
 $('zoom').classList.toggle('selected',closeup)
 const left=models[1],right=models[visible[1]],pair=f=>[left,right].map(f).join(' / ')
 $('liveDelta').textContent=left.done&&right.done?change(average(right),average(left)):'—'
 $('matchTitle').textContent=right.nav?(advice?'GPS + advice vs coordinated':'GPS vs coordinated'):'Green holds · right'
 $('liveGPS').textContent=right.nav?(right.done&&models[2].done?change(average(right),average(models[2])):'—'):right.holds
 $('liveBrake').textContent=pair(m=>m.brakes)
 $('liveJerk').textContent=pair(m=>m.samples?(m.jerk/m.samples).toFixed(2):'—')
 $('liveNear').textContent=pair(m=>m.closeCalls)
 dashboard();graph()
}
function clickMap(el,event,index){
 let r=el.getBoundingClientRect(),x=center[0]+((event.clientX-r.left)/r.width*600-300)/zoom,y=center[1]+((event.clientY-r.top)/r.height*600-300)/zoom
 const distance=([a,b])=>Math.hypot(x-a,y-b)
 let i=net.p.map((p,j)=>[distance(p),j]).sort((a,b)=>a[0]-b[0])[0][1],tool=$('tool').selectedIndex
 tour=false;tracking=null;focus=i;if(t>=600&&tool>=2){flash("Restart to edit the network or trigger an incident.");return}
 if(tool===1){
  let v=models[index].cars.map(v=>[distance(loc(v)),v.id]).sort((a,b)=>a[0]-b[0])[0]
  if(v){tracking=v[1];closeup=false}else flash('Wait for vehicles to enter.')
 }else if(tool===2){
  let e=net.edges.map(e=>[distance(xy(e,clamp(((x-e.x)*e.dx+(y-e.y)*e.dy)/e.l,0,1)*e.len,1)),e.id]).sort((a,b)=>a[0]-b[0])[0]
  if(e[0]<30)block(e[1]);else flash('Select a lane closer to the road.')
 }else if(tool===3||tool===4){
  fault={i,type:tool===3?'sensor':'out'};events.push([t,fault.type+' J'+(i+1)])
 }else if(tool===5){
  if(editor===null){editor=i;running=false}
  else{
   if(i!==editor){
    let exists=raw.pairs.some(([a,b])=>key(a,b)===key(editor,i))
    let pairs=exists?raw.pairs.filter(([a,b])=>key(a,b)!==key(editor,i)):[...raw.pairs,[editor,i]]
    try{let edited={...raw,pairs};net=new Network(edited);raw=edited;reset();running=false;flash(exists?'Street removed':'Street added')}catch(e){flash(e.message)}
   }
   editor=null
  }
 }
 update()
}
function modal(title,html){
 if(!$('dialog').open){pausedByDialog=running;running=false;$('dialog').showModal()}
 $('dt').textContent=title;$('body').innerHTML=html;update()
}
$('dialog').onclose=()=>{running=pausedByDialog&&!complete;update()}
$('close').onclick=()=>$('dialog').close()
function download(name,data,type='text/csv'){
 let a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function exportCSV(){
 let rows=['policy,second,arrivals,exited,waiting,outside,delay_s,passenger_delay_s,pedestrian_delay_s,fuel_proxy_L,last_ambulance_s,seed,scenario,demand_factor,gps_percent,noise_s,lag_s,speed_advice,stops,stopped_s,peak_braking,queue_releases,hard_brakes,mean_abs_jerk,near_episodes,phase_changes,holds,advice_s,network,reservation_s,events']
 models.forEach(m=>{
  let hist=m.history.slice()
  if(!t||t%5)hist.push([t,m.count,m.done,m.waiting,m.queue.length,m.delay,m.pdelay,m.walkDelay,m.fuel.toFixed(3),m.medTimes.at(-1)??''])
  for(let r of hist)rows.push([modes[m.mode],...r.slice(0,10),seed,raw.volume?'I-94':$('scenario').value,level,rate*100,noise,lag,+advice,r[10]??m.stops,r[11]??m.stopped,r[12]??m.peakBrake,r[13]??m.queuedThrough,r[14]??m.brakes,r[15]??m.jerk/Math.max(1,m.samples),r[16]??m.closeCalls,r[17]??m.switches,r[18]??m.holds,r[19]??m.advised,raw.name,m.mode>=2?reserveTime:.35,events.filter(([a])=>a<r[0]&&a>=Math.floor((r[0]-1)/5)*5).map(e=>e.join(':')).join('|')].join(','))
 })
 download('signalshift-'+seed+'-'+t+'.csv',rows.join('\n'))
}
function table(head,rows){
 return '<div class="scroll"><table><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
}
function average(m){return m.done?m.delay/m.done:0}
const fmt=n=>n.toFixed(1)+'s',mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0
const quantile=a=>a.length?fmt(a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1]):'—'
function results(){
 const rows=[['Completed trips',m=>m.done+' / '+m.count],['Mean travel time',m=>fmt(mean(m.times))],['Free-flow reference',m=>m.done?fmt(m.freeSum/m.done):'—'],['Extra time / trip',m=>m.done?fmt(average(m)):'—'],['Change vs detection',m=>m.mode===1?'Baseline':m.done&&models[1].done?change(average(m),average(models[1])):'—'],['95th percentile delay',m=>quantile(m.losses)],['Stopped / arrival so far',m=>fmt(m.stopped/(m.count||1))],['Stops',m=>m.stops],['Outside network',m=>m.queue.length],['Passenger delay',m=>fmt(m.pdelay)],['Walk requests served',m=>m.walked],['Pedestrian wait',m=>fmt(m.walkDelay)],['Ambulance time',m=>m.medTimes.length?fmt(m.medTimes.at(-1)):'—'],['Amber go decisions',m=>m.yellowGo],['Amber stop decisions',m=>m.yellowStop],['Protected / permissive lefts',m=>m.lefts.join(' / ')],['Queue releases',m=>m.queuedThrough],['Mean release headway',m=>m.queueGaps.length?fmt(mean(m.queueGaps)):'—'],['Occupied box hold',m=>m.redHolds+'s'],['Walk clearance hold',m=>m.pedHolds+'s'],['Exit blocked near line',m=>fmt(m.blocked)],['Lane changes',m=>m.changes],['Mean absolute jerk (m/s³)',m=>(m.jerk/Math.max(1,m.samples)).toFixed(3)],['Longitudinal close calls',m=>m.closeCalls],['Phase changes',m=>m.switches],['Comfort holds (s)',m=>m.holds],['Advice (vehicle seconds)',m=>m.advised.toFixed(1)],['Peak acceleration (m/s²)',m=>m.peakAccel.toFixed(2)],['Peak braking (m/s²)',m=>m.peakBrake.toFixed(2)],['Hard braking events',m=>m.brakes],['Emergency distance clamps',m=>m.caps],['Fuel proxy',m=>m.fuel.toFixed(1)+' L'],['CO₂ proxy',m=>(m.fuel*2.3).toFixed(1)+' kg']]
 modal('Trip results · '+stamp(t),'<p>'+(complete&&drained()?'Every trip has finished.':'Provisional results. Slow trips still in progress can lower the displayed mean.')+' Delay is elapsed time from demand to exit minus an isolated drive on the original route. Stopped time is shown separately.</p>'+table(['Metric',...modes],rows.map(([n,f])=>[n,...models.map(f)]))+'<p>Queue headway measures consecutive departures in the same lane and phase, at most ten seconds apart, after both drivers slowed below 0.5 m/s in the last 45 m. Flow diagnostics include residual warm-up traffic. Fuel and emissions are illustrative.</p><div class="row"><button class="dark" id="save">Export CSV</button><button id="batch">Benchmarks</button></div>')
 $('save').onclick=exportCSV;$('batch').onclick=gpsTrials
}
$('comfort').onclick=()=>modal('Reading the live comparison','<p>Vehicle detection is always on the left. Delay is the extra time per completed trip. Differences are provisional until all trips finish.</p><p>The GPS comparison uses a second controller running the same lane sensors, upstream observations, advance exit reservations and timing rules. Zero participation reproduces coordinated control in ordinary runs. Speed advice, when enabled, also affects the GPS side.</p><p>Hard braking counts episodes exceeding 3 m/s² of deceleration. Mean absolute jerk measures changes in acceleration at 0.1-second intervals. Close calls count entries into a same-lane time to collision under 1.5 seconds when the trailing vehicle is moving faster than 1 m/s. This narrow measure misses crossing conflicts. None of these metrics establishes real-world safety.</p><p>Open Benchmarks for completed experiments, feature tests and the independent SUMO replay.</p>')
function bench(){
 modal('Cross-check · SUMO','<p>13 Minneapolis junctions · Identical trip routes and recorded signal phases played back in SUMO with independent driver behavior. These are mean total travel times. The signals replay without responding to SUMO queues, and pedestrians are represented only by the recorded crossing phases.</p>'+table(['Seed','Controller','Completed','Signalshift','SUMO','Teleports','Collisions'],cityCheck.trim().split('\n').slice(1).map(l=>{let r=l.split(',');return [r[0],modes[+r[1]],r[3]+' / '+r[2],r[4]+'s',r[5]+'s',r[6],r[7]]}))+'<button id="cityDownload">Download replay results</button><h3>Single junction calibration</h3><p>One four-arm junction. Two arrival patterns selected a restart multiplier by minimizing mean trip-time error over five candidates. A third pattern tested that choice. SUMO received the corresponding signal traces.</p>'+table(['Case','Multiplier','Trips','Lab (s)','SUMO (s)','Absolute error (s)'],checkData.trim().split('\n').slice(1).map(l=>{let r=l.split(',');return [r[1]+' '+(+r[0]+1),r[2],r[3],r[5],r[7],r[8]]}))+'<p>This tests a single crossing with straight-through traffic, not a city or a field installation.</p><button id="sumo">Download calibration</button>')
 $('cityDownload').onclick=()=>download('sumo-city.csv',cityCheck)
 $('sumo').onclick=()=>download('calibration.csv',checkData)
}
$('candidate').onchange=e=>{
 visible[1]=Number(e.target.value)
 cards();update()
 maps.forEach((g,j)=>draw(g,models[visible[j]]))
}
$('method').onclick=()=>modal('How Signalshift works',`<p>Every run sends identical trips to five controllers. Vehicle detection stays on the left. Switch the right map without resetting traffic. Results includes all five. Run demo restarts at 16× without incidents. Incident replay closes a road at 02:30, reopens at 03:30 and dispatches at 04:10.</p>
<p><b>Route-aware</b> uses simulated navigation reports every three seconds, with configurable ETA error and network lag. Cyan arcs show incoming reports for the selected junction. The display looks ahead 90 seconds. Decisions weight reports up to 42 seconds away, alongside approaching traffic and queue pressure. Zero participation uses the coordinated rules. Route updates replace stale predictions. The demo simulates timing noise, delayed packets and occasional wrong turn forecasts. Enable speed advice in Configure to pace connected drivers toward estimated greens. The default 50% load halves the old arrival probabilities. Select 100% demand to replay the previous load. Changing participation replays the same trips to the current time at the new percentage. No real location data is collected.</p><p><b>Fixed time</b> uses the best of eight schedules tested per demand profile on three training seeds. It cycles through horizontal and vertical traffic, protected left turns and a pedestrian phase. <b>Detection</b> uses local stop-line demand. <b>Coordinated</b> uses lane depth, approaching traffic, downstream space, opposing gaps and upstream forecasts. All three advanced controllers see simulated lane positions, speeds and intended turns beyond the local detector. This is a richer sensor assumption. <b>Q-learning hybrid</b> adds a policy trained on 56 v0.8 episodes before advance booking. It can hold, serve the strongest request or choose the oldest request in close decisions with enough training examples. Walk requests get priority after seven seconds subject to competing overrides and clearance.</p>
<p>Advanced policies estimate stopping distance before changing green and can reserve exit space earlier to reduce sudden conflicts. Responsive policies prioritize long-waiting serviceable heads after 26 seconds, subject to clearance, minimum greens and competing queues. A sensor failure restores a timed cycle. An outage requires a two-second stop and a clear crossing. Select Repair to clear a fault.</p>
<p>Click a junction to inspect it. Switch to Track vehicle to follow a trip. Forecast highlights stopped traffic and weighted incoming groups on predictive maps. Click two junctions in Edit streets to toggle their connection. Crossings only connect at shared vertices.</p>
<p><b>Trip delay</b> compares finished journeys with the same drivers on empty roads, with identical acceleration, turns and speed limits. <b>Stopped</b> counts time below 0.5 m/s and entrance waits per arrival. Traffic warms for 60s before the ten-minute demand period. Then the network drains with no new trips. The 90-minute total limit flags unfinished runs. The results panel shows all controllers.</p>
<p>Vehicles move every 0.1s with an Intelligent Driver Model variant. Four driver styles vary following gap, acceleration, response lag and hesitation. Trucks and buses need extra room. A nominal three-second yellow can extend for a committed vehicle. Two all-red seconds can extend until vehicles and pedestrians clear. Left turns use protected phases or gaps in oncoming traffic. Signal decisions update once per second. Drivers use shortest paths with closure detours. Buses have higher occupancy. Pedestrians request an exclusive crossing. No physical collision or traffic safety validation. Estimates are synthetic and independent of Google.</p>
<p>Record captures both visible maps and metrics locally. Stop to download. Use a desktop browser for simultaneous comparison.</p>`)
$('setup').onclick=()=>{
 modal('Configure experiment',`<p>Applying settings restarts all five policies with matching trips.</p><div class="fields"><label>Seed<input type="number" id="seed" min="1" max="999999" value="${seed}"></label><label>Demand<select id="load">${[.5,.75,1,1.25,1.5,2].map(n=>'<option '+(level===n?'selected':'')+' value="'+n+'">'+n*100+'%</option>').join('')}</select></label><label>ETA error ±s<input type="number" min="0" max="20" id="noise" value="${noise}"></label><label>Link delay (s)<input type="number" min="0" max="8" id="lag" value="${lag}"></label><label>Advance booking<select id="advance"><option value="2.4">Standard · 2.4s</option><option value="3.8">Early · 3.8s</option><option value="0.35">Local · 0.35s</option></select></label><label>Speed advice<select id="advice"><option>Off</option><option>Follow phase timing</option></select></label></div>
 <h3 style="margin-top:20px">Street network</h3><p id="network">${raw.name} · ${raw.pts.length} junctions</p><div class="row"><button id="default">Restore grid</button><button id="larger">7 × 7 grid</button><button id="big">9 × 9 grid</button><button id="import">Import GeoJSON</button><button id="geo">Export GeoJSON</button><input hidden type="file" id="file" accept=".json,.geojson"></div><p class="muted">Import a connected LineString or MultiLineString FeatureCollection with 5–100 shared vertices. For the Minneapolis preset select a time from the main toolbar. Use a cropped street network. Each vertex becomes a signal and all links are two-way. Geometry is rescaled.</p><button class="green" id="apply">Apply and restart</button>`)
 let pending=raw
 $('advance').value=String(reserveTime);$('advice').selectedIndex=+advice
 for(let [id,n] of [['larger',7],['big',9]])$(id).onclick=()=>{pending=grid(n);$('network').textContent=n+' × '+n+' · '+(n*n)+' junctions'}
 $('default').onclick=()=>{pending=grid();$('network').textContent='Midtown grid · 25 junctions'}
 $('import').onclick=()=>$('file').click()
 $('file').onchange=async e=>{
  try{let file=e.target.files[0];if(file.size>2000000)throw Error('File larger than 2 MB')
   let obj=geo(JSON.parse(await file.text()));new Network(obj);pending=obj;$('network').textContent='Imported · '+obj.pts.length+' junctions'
  }catch(err){$('network').textContent='Import failed. '+err.message}
 }
 $('geo').onclick=()=>download('streets.geojson',JSON.stringify({type:'FeatureCollection',features:pending.pairs.map(pair=>({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:pair.map(i=>pending.volume?nodesMN[i].slice(1,3):[pending.pts[i][0]/10000,-pending.pts[i][1]/10000])}}))}),'application/json')
 $('apply').onclick=()=>{seed=clamp(Math.floor(+$('seed').value)||42,1,999999);level=+$('load').value;noise=clamp(Math.round(+$('noise').value),0,20);lag=clamp(Math.round(+$('lag').value),0,8);reserveTime=+$('advance').value;advice=!!$('advice').selectedIndex;raw=pending;net=new Network(raw);pausedByDialog=true;$('dialog').close();reset()}
}
$('reset').onclick=()=>reset()
$('play').onclick=()=>{if(complete)reset(demo);else{if(acc===1)acc=0;running=!running;update()}}
$('step').onclick=()=>{running=false;tick();acc=1;update()}
$('place').onchange=e=>{
 const hour=Number(e.target.value)
 if(hour<0)return
 raw=hour?minneapolis(hour):grid()
 $('scenario').selectedIndex=hour?[5,8,16,22].indexOf(hour):0
 net=new Network(raw);reset()
}
$('scenario').onchange=()=>reset();$('volume').onchange=()=>{level=+$('volume').value;reset()}
$('replay').onclick=()=>startReplay(true)
$('demo').onclick=()=>startReplay(false)
function startReplay(withEvents){incidents=withEvents;$('speed').value='16×';$('tool').selectedIndex=0;tour=false;reset(true)}
$('medic').onclick=()=>{send=true;update();if(!running)flash('Dispatch queued for the next step.')}
$('block').onclick=()=>{block(incident>=0?-1:net.main[Math.floor((net.main.length-1)/2)].id);update()}
$('heat').onclick=()=>{heat=!heat;update()}
$('zoom').onclick=()=>{closeup=!closeup;tour=false;tracking=null;update()}
$('pick').onclick=()=>{let vs=models[visible[1]].cars;let v=vs.find(v=>!v.warm&&v.truck)||vs.find(v=>!v.warm)||vs[0];if(v){tracking=v.id;closeup=false;tour=false;update()}else flash('No cars on the road.')}
$('tour').onclick=()=>{closeup=false;tour=!tour;tracking=null;update()}
$('follow').onclick=()=>{closeup=false;tour=false;tracking=null;zoom=1;center=[300,300];update()}
$('tool').onchange=()=>{editor=null;demo=false;update()}
$('repair').onclick=()=>{fault=null;events.push([t,'Repair']);update()}
$('csv').onclick=$('export').onclick=exportCSV;$('benchmark').onclick=bench;$('result').onclick=results
$('legend').innerHTML=['Moving','Stopped','Bus','Pedestrian','Green','Left turn','Ambulance','GPS report','Yellow','Truck'].map((x,i)=>'<span><i style="--c:'+['#91acc3','#ff9254','#a26bd8','#d7ac23','#12b189','#9462b4','#289dff','#0aabab','#db9c00','#d28da9'][i]+'"></i>'+x+'</span>').join('')
const studio=document.createElement('canvas');studio.width=1920;studio.height=1080
let recorder=null,prev=performance.now()
function film(){
 let g=studio.getContext('2d'),m=models[visible[1]],base=models[visible[0]],s=m.sig[focus],nav=m.nav
 const ink='#102337',mint='#64efd0',low='#acc6db'
 g.fillStyle=ink;g.fillRect(0,0,1920,1080)
 function label(text,x,y,size,color='white',weight=600){g.fillStyle=color;g.font=weight+' '+size+'px system-ui';g.fillText(text,x,y,x===1445?412:1920-x-25)}
 label('Signalshift 1.2',46,66,38,mint)
 label('Can a traffic light see you coming?',400,66,43)
 label((raw.volume?raw.name:$('scenario').value)+'    '+stamp(t),1500,62,28,low)
 visible.forEach((i,j)=>{
  let x=46+680*j,u=models[i]
  g.drawImage(maps[j].canvas,x,166,650,650)
  label(modes[i],x,137,32)
  label(j?(nav?Math.round(rate*100)+'% GPS':'Challenger'):'Baseline',x+473,137,26,j?mint:low)
  label($('d'+i).textContent+' trip delay',x,868,30)
  label(u.stops+' stops',x+432,868,29,low)
 })
 g.fillStyle='#1b344c';g.beginPath();g.roundRect(1410,104,468,777,23);g.fill()
 label('Junction '+(focus+1),1445,163,34)
 if(nav){
 label('Predicted arrivals · next 90s',1445,222,26,low)
 let max=Math.max(1,...s.bins)
 for(let j=0;j<18;j++){let h=110*s.bins[j]/max;g.fillStyle=mint;g.fillRect(1445+j*22,358-h,16,h+1)}
 label('Now',1445,393,21,low);label('45s',1627,393,21,low);label('90s',1794,393,21,low)
 label('Incoming GPS reports',1445,462,26,low)
 s.pred.slice().sort((a,b)=>a.dt-b.dt).slice(0,4).forEach(({dt,msg},k)=>{label(msg.move,1445,512+k*52,26);label('ETA '+dt+'s',1700,512+k*52,26,mint)})
 if(!s.pred.length)label('Watching local traffic',1445,516,24)
 label($('decision').textContent,1445,764,29,mint);label(s.reason.split(' · ')[0],1445,811,24,low)
 }else{
 label(phaseName(s),1445,250,30,mint)
 label(s.reason,1445,305,23)
 phases.forEach((name,i)=>{label(name,1445,425+62*i,26,low);label((s.scores[i]||0).toFixed(1),1750,425+62*i,26)})
 label('Stopped vehicles · '+s.stops,1445,785,26)
 }
 let story=!nav?'Same trips, same physics. Compare '+modes[visible[1]]+' with vehicle detection.':complete?'All trips complete. Trip delay includes braking, queueing and acceleration.':t>=600?'Arrivals ended. Remaining drivers are finishing their trips.':t<95?'Both maps start with the same drivers. '+Math.round(rate*100)+'% share ETAs on the right.':t<196?'Drivers brake for yellow or commit to crossing. The next green can wait.':incident>=0?'A road closes. New routes change the arrival forecast.':t<360?'Cyan arcs carry simulated ETAs to the selected signal.':t<495?'Earlier exit reservations let approaching drivers plan around conflicts.':'Vehicle delay '+change(average(m),average(base))+'     /     Stops '+change(m.stops,base.stops)+'     /     Pedestrian wait '+change(m.walkDelay,base.walkDelay)
 label(story,46,964,Math.min(36,Math.floor(3100/story.length)))
 label('Simulated traffic    /    Seed '+seed+'    /    '+m.count+' arrivals    /    '+Math.round(level*100)+'% demand    /    60s warm-up',46,1024,24,low)
 g.fillStyle=mint;g.fillRect(46,1058,1830*Math.min(1,t/600),5)
}

$('record').onclick=()=>{
 if(recorder){if(recorder.state==='recording')recorder.stop();return}
 try{
  film()
  let chunks=[],stream=studio.captureStream(30)
  recorder=new MediaRecorder(stream,{videoBitsPerSecond:7000000,...(MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42002a')?{mimeType:'video/mp4;codecs=avc1.42002a'}:{})})
  recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  recorder.onstop=()=>{
   let type=recorder.mimeType;stream.getTracks().forEach(tr=>tr.stop())
   if(chunks.length)download('signalshift.'+(type.includes('mp4')?'mp4':'webm'),new Blob(chunks,{type}))
   ending=false;recorder=null;$('record').textContent='● Record';$('record').classList.remove('on')
  }
  recorder.start(500);$('record').textContent='■ Stop';$('record').classList.add('on')
  flash('Recording both maps. Stop to save the video.')
 }catch(err){recorder=null;flash('Video capture unavailable. Try desktop Chrome.')}
}
function frame(now){
 let dt=Math.min(.2,(now-prev)/1000);prev=now
 if(running){
  acc+=dt*(t>=600?Math.max(16,parseInt($('speed').value)*3):parseInt($('speed').value))
  if(acc>=1){
   while(acc>=1&&!complete){acc--;tick()}
   update()
   if(complete){if(recorder&&recorder.state==='recording'){maps.forEach((g,j)=>draw(g,models[visible[j]]));film()
    if(demo&&!incidents&&reserveTime===2.4&&rate===.5&&visible[1]===4&&raw.name==='Midtown grid'&&raw.pairs.length===40&&level===.5&&noise===3&&lag===1&&!advice&&!events.length){
     ending=true
     const active=recorder, timer=setInterval(()=>{if(recorder===active&&active.state==='recording')endFrame();else clearInterval(timer)},80)
     setTimeout(()=>{clearInterval(timer);if(recorder===active&&active.state==='recording')active.stop()},6400)
    }else recorder.stop()
   }results()}
  }
 }
 let target=[300,300],z=1;if(closeup){target=net.p[focus];z=3.3/unit()}
 if(tour){
  let a=models[visible[1]].ambulance
  target=a?.e&&!a.finished?loc(a):[300+120*Math.sin(t*.021),300+120*Math.cos(t*.026)]
  z=1.65+.23*Math.sin(t*.035)
 }else if(tracking!==null){
  let v=visible.map(i=>models[i].cars.find(v=>!v.warm&&v.id===tracking)).find(Boolean)
  if(v){target=loc(v);z=3.5/unit()}
 }
 let f=Math.min(1,dt*5)
 zoom+=(z-zoom)*f;center=center.map((x,i)=>x+(clamp(target[i],300/zoom,600-300/zoom)-x)*f)
 maps.forEach((g,j)=>draw(g,models[visible[j]]))
 if(recorder&&!ending)film()
 requestAnimationFrame(frame)
}
reset();window.onresize=graph;requestAnimationFrame(frame)
