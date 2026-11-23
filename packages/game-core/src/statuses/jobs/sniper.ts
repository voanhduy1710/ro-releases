import {registerStatus} from '../registry.ts'

// ref: status.cpp:11630-11632 (val2 = 10 × level critical, val3 = 3 × level Hit); 6771, 6842, 6915, 6976, 7056, 7127
// (+5 to every stat); 7513-7514, 7551-7552; battle.cpp:4370-4371 (+2 × level % attack).
registerStatus('Truesight',{
  stats(_status,stats){stats.str+=5;stats.agi+=5;stats.vit+=5;stats.int+=5;stats.dex+=5;stats.luk+=5},
  modify(status,self){self.critical+=10*status.level;self.hit+=3*status.level},
  attackPercent:status=>2*status.level
})
// ref: status.cpp:11347-11348 (val2 = (level + 1) / 2), 7635-7636. The move-speed part has no map to act on.
registerStatus('Windwalk',{modify(status,self){self.flee+=Math.trunc((status.level+1)/2)}})
