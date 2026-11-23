import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect,it,vi} from 'vitest'
import {GrfSet} from './grf/grf-set.ts'
import {run} from './run.ts'
import {GrfArchive} from './grf/grf-archive.ts'

vi.mock('./paths.ts',async original=>({...await original<typeof import('./paths.ts')>(),clientAvailable:true,clientDir:'synthetic-client'}))

it('palette-only extraction opens standard/fallback archives once, inserts palette sources and skips name tables',()=>{
  const outDir=mkdtempSync(join(tmpdir(),'ro-palette-run-')),grf=new GrfSet([])
  const open=vi.spyOn(GrfSet,'open').mockReturnValue(grf),close=vi.spyOn(grf,'close'),has=vi.spyOn(grf,'has')
  const extra=vi.spyOn(grf,'includeOptionalArchives').mockImplementation(()=>{})
  try{
    expect(run(['palettes','--out',outDir],()=>{})).toBe(0)
    expect(open).toHaveBeenCalledTimes(1)
    expect(extra).toHaveBeenCalledWith('synthetic-client',['pal.grf','hair-dyes.grf'],2)
    expect(has).not.toHaveBeenCalled();expect(close).toHaveBeenCalledTimes(1)
  }finally{vi.restoreAllMocks();rmSync(outDir,{recursive:true,force:true})}
})

it('inserts palette archives before the fallback, owns their handles and closes partial opens on failure',()=>{
  const directory=mkdtempSync(join(tmpdir(),'ro-palette-handles-'))
  const archive=(path:string,names:string[])=>({path,has:(name:string)=>names.includes(name),close:vi.fn()}) as unknown as GrfArchive
  const standard=archive('standard',['standard']),fallback=archive('fallback',['palette']),palette=archive('palette',['palette'])
  const grf=new GrfSet([standard,fallback])
  writeFileSync(join(directory,'palette.grf'),'fixture');writeFileSync(join(directory,'bad.grf'),'fixture')
  const open=vi.spyOn(GrfArchive,'open').mockReturnValue(palette)
  try{
    grf.includeOptionalArchives(directory,['missing.grf','palette.grf'],1)
    expect(grf.source('standard')).toBe(standard);expect(grf.source('palette')).toBe(palette)
    grf.close();expect(standard.close).toHaveBeenCalledTimes(1);expect(fallback.close).toHaveBeenCalledTimes(1);expect(palette.close).toHaveBeenCalledTimes(1)
    const partial=archive('partial',['palette']),base=archive('base',[]),failed=new GrfSet([base])
    open.mockImplementation(path=>{if(path.endsWith('bad.grf'))throw new Error('bad archive');return partial})
    expect(()=>failed.includeOptionalArchives(directory,['palette.grf','bad.grf'],1)).toThrow('bad archive')
    expect(partial.close).toHaveBeenCalledTimes(1);expect(base.close).not.toHaveBeenCalled();failed.close();expect(base.close).toHaveBeenCalledTimes(1)
  }finally{vi.restoreAllMocks();rmSync(directory,{recursive:true,force:true})}
})
