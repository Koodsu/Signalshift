const fs=require('fs')
module.exports=Function(['city.js','engine.js','gps.js','adaptive.js','policy.js'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n')+';return {minneapolis,Sim,Network,grid,demand,range,setupGPS,warm,plans,policy,profile,freeTrip,setReaction:x=>REACTION=x}')()
