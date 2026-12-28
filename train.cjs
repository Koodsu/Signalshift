const fs=require('fs'),{Sim,Network,grid,demand,warm,plans}=require('./lib.cjs')
let q={}
for(let k=0;k<56;k++){
 let seed=2601+k,sc=k%4,net=new Network(grid(k%9===0?7:5)),load=[.45,.55,.65,.5][(k>>2)%4]
 let m=new Sim(net,3,q,true,seed);m.explore=.26-.21*k/56
 warm(m,demand(net,seed+886,sc,load).slice(0,60))
 for(let r of demand(net,seed,sc,load))m.step(r)
 if(k%8===7)console.log(k+1,Object.keys(q).length)
}
for(let row of Object.values(q))row.a=row.a.map(x=>+x.toFixed(5))
fs.writeFileSync(__dirname+'/policy.js','const policy='+JSON.stringify(q)+'\n')
