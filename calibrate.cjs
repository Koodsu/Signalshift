const {Sim,Network,range,setReaction}=require('./lib.cjs')
const result=[]
for(const [idx,freq] of [[0,[6,8,10,12]],[1,[4,6,8,10]],[2,[5,9,7,8]]]){
 let net=new Network({pts:[[300,300],[180,300],[420,300],[300,180],[300,420]],pairs:[[1,0],[2,0],[3,0],[4,0]]})
 let cases=[.65,.85,1,1.15,1.35].map(factor=>{
  setReaction(factor)
  let m=new Sim(net,0),trace=[],cars=[],id=0
  for(let t=0;t<650;t++){
   let row={cars:[],walks:[]}
   if(t<420)for(let a=1;a<=4;a++)if((t+a)%freq[a-1]===0){
    row.cars.push({id:++id,a,b:a%2?a+1:a-1,pax:1,max:13,acc:2.6,length:4.8,head:1.45,gap:2,brake:2.2,reaction:1,hesitate:0,accept:4,bias:0});cars.push([t,a,id])
   }
   m.step(row);let x=m.sig[0];trace.push(x.yellow?x.phase+10:x.clear?-1:x.phase)
  }
  return {factor,cars,trace,count:m.done,time:m.times.reduce((a,b)=>a+b,0)/m.done}
 })
 result.push(cases)
}
console.log(JSON.stringify(result))
