const $=id=>document.getElementById(id),colors=['#8699b3','#3579ec','#00987d','#ac6bdf','#00a682'],descriptions=['Scheduled green and walk phases','Baseline · Local detectors','Queue pressure and upstream flow','Queue pressure with learned decisions','GPS arrival times and local detectors']
const stamp=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
let raw=grid(),closed=[],net=new Network(raw),t=0,stream,models,running=true,acc=0,seed=42,level=.5,focus=12,tracking=null,zoom=1,center=[300,300],tour=false,heat=false,incident=-1,until=0,fault=null,send=false,demo=false,events=[],editor=null,pausedByDialog=false
let visible=[1,4],maps=[],bg=document.createElement('canvas')
bg.width=bg.height=1200
function road(g,e,width,c){
 g.lineWidth=width;g.strokeStyle=c;g.beginPath();g.moveTo(e.x,e.y);g.lineTo(e.x+e.dx*e.l,e.y+e.dy*e.l);g.stroke()
}
function dot(g,x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,7);g.fill()}
function terrain(){
 let g=bg.getContext('2d'),rand=rng(781)
 g.setTransform(2,0,0,2,0,0);g.fillStyle='#17293c';g.fillRect(0,0,600,600)
 if(raw.n===5)for(let i=-1;i<5;i++)for(let j=-1;j<5;j++){
  let park=[[0,1],[3,0],[1,3],[4,2],[2,-1]].some(([a,b])=>a===i&&b===j),x=60+i*120+20,y=60+j*120+20
  g.fillStyle=park?'#21483f':'#203446';g.fillRect(x,y,80,80)
  if(park){
   g.fillStyle='#446359';g.fillRect(x+37,y,5,80);g.fillRect(x,y+38,80,5)
  }else{
   let n=rand()>.42?2:1
   for(let a=0;a<n;a++)for(let b=0;b<2;b++){
    let u=x+5+a*75/n,v=y+5+b*37,w=75/n-5
    g.fillStyle='#112438';g.fillRect(u+2,v+3,w,31)
    g.fillStyle=rand()>.5?'#31475d':'#293f55';g.fillRect(u,v,w,31)
    g.fillStyle='#465c71';g.fillRect(u,v,w,1.5);g.fillRect(u+4,v+5,9,6)
    g.fillStyle='#22374c';g.fillRect(u+4,v+12,9,2)
   }
  }
  for(let a=0;a<(park?30:6);a++){
   let u=x+rand()*80,v=y+rand()*80
   if(!park){if(a%2)u=x;else v=y}
   dot(g,u,v,park?3+rand()*4:3,rand()>.5?'#285746':'#2b6552')
  }
 }
 if(raw.volume){
  g.fillStyle='#88abc1';g.font='600 13px system-ui'
  g.fillText('MINNEAPOLIS    /    DOWNTOWN',42,51)
  g.fillStyle='#c2d9e9';g.font='600 24px system-ui'
  g.fillText('Marquette Ave  ·  2nd Ave S  ·  3rd Ave S',42,86)
  g.textAlign='center';g.font='600 14px system-ui'
  for(let [i,label] of ['9th St S','8th St S','7th St S','6th St S'].entries()){
   const [x,y]=net.p[i+1];g.fillText(label,x,y-36)
  }
  g.textAlign='left'
  for(let id of [0,1,2,3,6,7]){
   let [x,y]=net.p[id]
   for(let k=0;k<4;k++){
    const a=x+21+27*(k%2),b=y+21+26*Math.floor(k/2)
    g.fillStyle=k===2?'#235247':'#334c62';g.fillRect(a,b,24,23)
    g.fillStyle=k===2?'#38725b':'#263a50';g.fillRect(a+4,b+4,10,9)
   }
  }
  g.fillStyle='#b3c9da';g.font='15px system-ui';g.fillText('I-94 demand profile   /   '+raw.volume.toLocaleString()+' vehicles per hour',42,514)
  g.font='13px system-ui';g.fillText('Signal locations © OpenStreetMap contributors · Simplified links',42,542)
 }
 if(raw.n>5){
   let pitch=600/raw.n
   for(let i=0;i<raw.n-1;i++)for(let j=0;j<raw.n-1;j++){
    let x=(i+.5)*pitch+15,y=(j+.5)*pitch+15
    g.fillStyle=rand()<.14?'#265143':'#2e445a';g.fillRect(x,y,pitch-30,pitch-30)
    g.fillStyle='#1c334a';g.fillRect(x+6,y+6,12,8);g.fillRect(x+pitch-48,y+pitch-48,12,10)
   }
  }
 let w=unit()
 for(let [k,c] of [[38,'#42566b'],[34,'#0e1b2a']])for(let e of net.edges)road(g,e,w*k,c)
 g.setLineDash([5,5]);for(let e of net.edges)road(g,e,1,'#546579')
 for(let e of net.edges){
  g.save();g.translate(e.x,e.y);g.rotate(Math.atan2(e.dy,e.dx));g.strokeStyle='#3b5269';g.lineWidth=.7*w
  g.beginPath();g.moveTo(20*w,7.6*w);g.lineTo(e.l-20*w,7.6*w);g.stroke();g.restore()
 }
 g.setLineDash([])
 for(let [x,y] of net.p)dot(g,x,y,16*w,'#0e1b2a')
 for(let e of net.edges){
  g.save();g.translate(e.x,e.y);g.rotate(Math.atan2(e.dy,e.dx));g.scale(w,w)
  g.fillStyle='#677887';for(let y=-14;y<15;y+=4)g.fillRect(17,y,3,2)
  g.restore()
 }
}
function unit(){return raw.n?5/raw.n:clamp(Math.min(...net.edges.map(e=>e.l))/60,.22,.85)}
function xy(e,x,l){
 let w=unit(),r=19*w+Math.min(1,x/e.len)*(e.l-38*w),off=(l?11:4)*w
 return [e.x+e.dx*r-e.dy*off,e.y+e.dy*r+e.dx*off]
}
function pose(e,x,l,b){
 if(!b||x>=0)return xy(e,x,l)
 let a=xy(b.from,b.from.len,b.l),z=xy(e,0,l),u=clamp(1+x/b.length,0,1)
 if(!b.kind)return a.map((v,i)=>v+(z[i]-v)*u)
 let pivot=net.p[e.a],r=b.kind>0?.85:.2
 return a.map((v,i)=>v*(1-u)**2+2*u*(1-u)*(pivot[i]*(1-r)+(v+z[i])*.5*r)+z[i]*u*u)
}
function loc(v){
 let l=v.l,clock=t*10+600
 if(v.change){let u=clamp((clock-v.change.start-10+10*acc)/18,0,1);l=v.change.from+(v.l-v.change.from)*u*u*(3-2*u)}
 let p=pose(v.e,v.x,l,v.box)
 if(v.prev&&running&&v.prev[0]===v.e)p=pose(v.e,v.prev[1]+(v.x-v.prev[1])*acc,l,v.box||v.prev[3])
 else if(v.prev&&running){let q=pose(...v.prev);p=p.map((x,i)=>q[i]+(x-q[i])*acc)}
 return p
}
function cards(){
 $('cards').innerHTML='';$('key').innerHTML=''
 maps=visible.map(i=>{
  $('cards').insertAdjacentHTML('beforeend',`<article><div class="heading"><div class="row"><i style="--c:${colors[i]}"></i><h2>${modes[i]}</h2><small class="push" id="badge${i}"></small></div><small>${descriptions[i]}</small></div><canvas class="map" aria-label="${modes[i]} map" width="900" height="900" id="map${i}"></canvas><div class="stats"><div><small>Trip delay</small><b id="d${i}"></b></div><div><small>Stopped</small><b id="w${i}"></b></div><div><small>Exited</small><b id="e${i}"></b></div></div><div class="foot" id="f${i}"></div></article>`)
  $('key').insertAdjacentHTML('beforeend',`<span><i style="--c:${colors[i]}"></i>${modes[i]}</span>`)
  let el=$('map'+i);el.onclick=e=>clickMap(el,e,i);return el.getContext('2d')
 })
}
function draw(g,m){
 let w=unit()
 g.setTransform(1.5,0,0,1.5,0,0);g.fillStyle='#122235';g.fillRect(0,0,600,600)
 g.translate(300,300);g.scale(zoom,zoom);g.translate(-center[0],-center[1])
 g.drawImage(bg,0,0,600,600)
 if(heat)m.sig.forEach((s,i)=>{
  let [x,y]=net.p[i],r=50*w,grad=g.createRadialGradient(x,y,0,x,y,r)
  grad.addColorStop(0,'rgba(255,91,30,'+Math.min(.87,(s.stops+s.forecast)/9)+')');grad.addColorStop(1,'#f8551100');dot(g,x,y,r,grad)
 })
 let amb=m.ambulance
 if(amb&&!amb.finished){
  let path=amb.e?[amb.e,...net.path(amb.e.b,amb.b,m.routes)]:net.path(amb.a,amb.b,m.routes)
  for(let e of path){road(g,e,16*w,'#167cfc66');g.setLineDash([8,7]);g.lineDashOffset=-(t+acc)*8;road(g,e,2*w,'#59d5ff');g.setLineDash([])}
 }
 if(incident>=0){
  let e=net.edges[incident],x=e.x+e.dx*e.l/2-e.dy*8*w,y=e.y+e.dy*e.l/2+e.dx*8*w
  dot(g,x,y,11*w,'#e04130');g.fillStyle='white';g.fillRect(x-7*w,y-2*w,14*w,4*w)
 }
 for(let e of net.edges){
  let s=m.sig[e.b]
  g.save();g.translate(...net.p[e.b]);g.rotate(Math.atan2(e.dy,e.dx));g.scale(w,w)
  g.fillStyle=fault?.i===e.b&&fault.type==='out'?'#ffbc35':s.yellow&&(s.phase%2===e.axis)?'#ffcd29':s.clear?'#e95859':s.phase===e.axis?'#38f4a9':s.phase===e.axis+2?'#c9a1ff':'#eb5d61'
  if(zoom>1.4){
   let color=g.fillStyle;g.fillStyle='#091422';g.beginPath();g.roundRect(-15.5,1,5,14,2);g.fill()
   for(let lamp=0;lamp<3;lamp++)dot(g,-13,4+4*lamp,1.55,lamp===(color==='#ffcd29'?1:(color==='#e95859'||color==='#eb5d61')?0:2)?color:'#24384a')
  }else g.fillRect(-15,2,3,12)
  g.restore()
 }
 m.sig.forEach((s,i)=>{
  let [x,y]=net.p[i]
  if(i===focus){g.strokeStyle='#baddff';g.lineWidth=1.5;g.beginPath();g.arc(x,y,21*w,0,7);g.stroke()}
  if(s.ped.length)dot(g,x+18*w,y+18*w,3*w,'#f9dd81')
  s.crossing.forEach((p,k)=>dot(g,x+(k%2?-18:18)*w,y+(-15+p.x*30/13)*w,2.7*w,'#ffe799'))
  if(s.eta!==null&&m.mode>=2){g.fillStyle='#94e5ff';g.font='bold 12px system-ui';g.fillText(s.eta+'s',x-9,y-23)}
  if(fault?.i===i){g.fillStyle='#ffc650';g.font='bold 18px system-ui';g.fillText('!',x-3,y+6)}
 })
 for(let v of m.cars){
  let [x,y]=loc(v)
  g.save();g.translate(x,y);let angle=Math.atan2(v.e.dy,v.e.dx);if(v.box&&v.x<0){let a=Math.atan2(v.box.from.dy,v.box.from.dx);angle=a+Math.atan2(Math.sin(angle-a),Math.cos(angle-a))*(1+v.x/v.box.length)}g.rotate(angle);g.scale(w,w)
  let len=Math.max(4,v.length*.88)
  g.fillStyle=v.med?'white':v.bus?'#bc94ff':v.truck?'#e7b4d2':v.speed<.5?'#ff9856':'#c0dafa'
  if(zoom>1.4){
   let length=Math.max(5.6,len),width=v.bus||v.truck?4.2:3.5
   g.beginPath();g.roundRect(-length/2,-width/2,length,width,.85);g.fill()
   g.fillStyle='#21384e';g.fillRect(length/2-1.9,-width*.4,1.1,width*.8)
   if(!v.truck&&!v.bus)g.fillRect(-length/2+1,-width*.36,.8,width*.72)
   if(v.bus)for(let a=-length/2+.8;a<length/2-2;a+=1.25)g.fillRect(a,-width*.36,.84,width*.72)
   g.fillStyle=v.accel< -1||v.speed<.5?'#ff421c':'#973339'
   for(let side of [-1,1])g.fillRect(-length/2,side*width*.28-.4,.8,.8)
  }else{
   g.fillRect(-len/2,-2.2,len,4.4)
   if(v.accel< -1||v.speed<.5){g.fillStyle='#ff6047';g.fillRect(-len/2,-2.2,1.6,4.4)}
  }
  if(v.med||v.id===tracking){
   g.strokeStyle=v.med?'#53cfff':'#fff';g.lineWidth=2;g.beginPath();g.arc(0,0,10,0,7);g.stroke()
   if(v.med)dot(g,0,0,3,acc>.5?'#3c94ff':'#fe5456')
  }
  g.restore()
 }
 if(m.nav)drawGPS(g,m,w)
 if(editor!==null)dot(g,...net.p[editor],8,'#35f5a0')
}
function graph(){
 let el=$('chart'),w=el.clientWidth,h=el.clientHeight
 el.width=2*w;el.height=2*h
 let g=el.getContext('2d');g.scale(2,2);g.font='12px system-ui'
 let max=Math.ceil(Math.max(40,...visible.flatMap(i=>models[i].history.map(r=>r[3])))/40)*40
 const span=Math.ceil(Math.max(t,600)/300)*300,X=n=>38+(w-60)*n/span,Y=n=>h-25-(h-46)*n/max
 for(let i=0;i<=4;i++){let y=Y(max*i/4);g.fillStyle='#577084';g.fillText(max*i/4,0,y+4);g.fillStyle='#e5ebef';g.fillRect(38,y,w-60,1)}
 g.fillStyle='#577084';for(let i=0;i<=span;i+=span/(w<450?4:5))g.fillText(stamp(i),X(i)-15,h-3)
 for(let i of visible){g.strokeStyle=colors[i];g.lineWidth=2.4;g.beginPath();g.moveTo(X(0),Y(0));for(let r of models[i].history)g.lineTo(X(r[0]),Y(r[3]));g.stroke()}
}
