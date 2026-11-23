import { endStatuses, startStatus } from '../fight/status-changes.ts'
import { registerStatus, statusEntry, type StatusContext } from './registry.ts'
import {skillLevel} from '../skills/level.ts'

function charge(ctx:StatusContext,amount:number):boolean {
  if(ctx.self.kind!=='player') return true
  if(ctx.self.sp<amount){endStatuses(ctx.step,ctx.self,[ctx.name]);return false}
  ctx.self.sp-=amount
  if(ctx.self.sp===0){endStatuses(ctx.step,ctx.self,[ctx.name]);return false}
  return true
}

// ref: status.cpp:11252-11257,14191-14199; the plan ends hiding immediately at zero SP.
registerStatus('Hiding',{
  tickMs:1000,
  tick(ctx){
    const remaining=Math.ceil((ctx.status.endsAtMs-ctx.step.atMs)/1000)
    if(remaining>0 && remaining%(ctx.status.level+3)===0) charge(ctx,1)
  }
})

// ref: status.cpp:11266-11276,14172-14176. The skill's first duration is its SP interval.
registerStatus('Cloaking',{
  start(ctx){return [skillLevel(ctx.step.data.skillByName('AS_CLOAKING')?.duration1,ctx.status.level) ?? 10000]},
  tickMs:status=>status.vals?.[0] ?? 10000,
  tick(ctx){charge(ctx,1)}
})

// ref: status.cpp:11258-11265,14178-14189. No GvG or Soul Linker multipliers in the kept jobs.
registerStatus('Chasewalk',{
  start(ctx){return [skillLevel(ctx.step.data.skillByName('ST_CHASEWALK')?.duration1,ctx.status.level) ?? 10000,10+ctx.status.level*2]},
  tickMs:status=>status.vals?.[0] ?? 10000,
  tick(ctx){
    if(!charge(ctx,ctx.status.vals?.[1] ?? 10+ctx.status.level*2)) return
    if(statusEntry(ctx.self.statuses,'Chasewalk2')!==undefined) return
    const duration=skillLevel(ctx.step.data.skillByName('ST_CHASEWALK')?.duration2,ctx.status.level) ?? 0
    if(duration>0) startStatus(ctx.step,ctx.self,'Chasewalk2',{
      level:2**(ctx.status.level-1),endsAtMs:ctx.step.atMs+duration,sourceId:ctx.self.id
    })
  }
})
registerStatus('Chasewalk2',{stats(status,stats){stats.str+=status.level}})
