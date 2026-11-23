import {registerStatus} from '../registry.ts'

// Pre-Renewal song statuses carry the caster's skill_unitsetting values (skill.cpp:5905-5960) in `vals`,
// already worked out per target by skills/second/bard.ts; status val2/val3 there are vals[0]/vals[1] here.

// ref: status.cpp:7633-7634,7729-7730. val3 is added to perfect dodge as stored (tenths), as the reference does.
registerStatus('Whistle',{modify(status,self){self.flee+=status.vals?.[0] ?? 0;self.perfectDodge+=status.vals?.[1] ?? 0}})
// ref: status.cpp:8453-8467. Joins the quicken family's maximum; vals[0] is 0 for a player holding a bow or gun.
registerStatus('Assncros',{
  aspdRate:status=>({quicken:status.vals?.[0] ?? 0}),
  fighter(status,self){const rate=1000-(status.vals?.[0] ?? 0);self.attackMotionMs=Math.max(1,Math.trunc(self.attackMotionMs*rate/1000));self.attackDelayMs=Math.max(1,Math.trunc(self.attackDelayMs*rate/1000))}
})
// ref: skill.cpp:10141-10180,10385-10486; skills/pipeline.ts reads vals[0] (cast %) and vals[1] (delay %).
registerStatus('Poembragi',{})
// ref: status.cpp:12500-12507,3202-3203. Max HP rate from the caster's VIT and Musical Lessons.
registerStatus('Appleidun',{poolPercent:(status,pool)=>pool==='hp'?status.vals?.[0] ?? 0:0})
