import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect,it,vi} from 'vitest'
import {writeSprite} from './write-sprite.ts'
import {GrfSet} from './grf/grf-set.ts'
import {ClientNames} from './names.ts'
import * as spr from './sprite/spr.ts'
import * as act from './sprite/act.ts'

it('writes one shared raw base palette for sheets with identical palette bytes',()=>{
  const outDir=mkdtempSync(join(tmpdir(),'ro-shared-palette-')),grf=new GrfSet([]),palette=Buffer.alloc(1024,20)
  vi.spyOn(grf,'read').mockReturnValue(Buffer.alloc(0))
  vi.spyOn(spr,'decodeSpr').mockReturnValue({version:0x201,indexedCount:1,rgbaCount:0,palette,frames:[{width:1,height:1,indices:Buffer.from([1]),rgba:Buffer.from([20,20,20,255])}]})
  vi.spyOn(act,'decodeAct').mockReturnValue({version:0x205,events:[],actions:[{delayMs:100,frames:[{event:-1,anchors:[],layers:[{sprite:0,x:0,y:0,trueColour:false,mirror:false,color:[255,255,255,255],scaleX:1,scaleY:1,rotation:0}]}]}]})
  try{
    const context={grf,names:new ClientNames(grf),outDir,directions:'needed' as const}
    writeSprite(context,'first','body','players','A');writeSprite(context,'second','head','players','B')
    const a=JSON.parse(readFileSync(join(outDir,'players/A.json'),'utf8')),b=JSON.parse(readFileSync(join(outDir,'players/B.json'),'utf8'))
    expect(a.indexed.palette).toEqual(expect.stringMatching(/^palettes\/base-[a-f0-9]{64}\.pal$/))
    expect(b.indexed.palette).toBe(a.indexed.palette)
    expect(readFileSync(join(outDir,a.indexed.palette))).toEqual(palette)
    expect(readdirSync(join(outDir,'palettes'))).toHaveLength(1)
  }finally{vi.restoreAllMocks();rmSync(outDir,{recursive:true,force:true})}
})
