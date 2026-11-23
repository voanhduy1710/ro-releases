import { readFileSync } from 'node:fs'
import { Window } from 'happy-dom'
import type { HTMLSelectElement } from 'happy-dom'
import { expect, it, vi } from 'vitest'

it('refreshes a previously dyed head, caches unchanged dyes and never reads back true-color sprite pixels',async()=>{
  const window=new Window()
  try{
    const html=readFileSync(new URL('../viewer/index.html',import.meta.url),'utf8');window.document.write(html)
    window.eval(`
      globalThis.readImages=[];globalThis.overlays=[];globalThis.dyeCalls=0;
      HTMLCanvasElement.prototype.getContext=()=>({});requestAnimationFrame=()=>0;
      createImageBitmap=async file=>({width:2,height:1,name:file.name});
      Option=function(text,value){const option=document.createElement('option');option.text=text;option.value=value;return option};
      OffscreenCanvas=class{
        constructor(width,height){this.width=width;this.height=height}
        getContext(){const canvas=this;return {
          drawImage(image){canvas.image=image},
          getImageData(){readImages.push(canvas.image.name);return {width:2,height:1,data:new Uint8ClampedArray([1,0,0,255,0,0,0,0])}},
          createImageData(width,height){return {width,height,data:new Uint8ClampedArray(width*height*4)}},
          putImageData(pixels){overlays.push([...pixels.data])}
        }}
      };
    `)
    window.eval(readFileSync(new URL('../viewer/palette.js',import.meta.url),'utf8'))
    window.eval('const dyeApply=SpritePalettes.apply;SpritePalettes={...SpritePalettes,apply(...args){dyeCalls++;return dyeApply(...args)}}')
    window.eval(/<script>([\s\S]+?)<\/script>/.exec(html)![1]!+'\nglobalThis.spriteStore=sprites')
    const palette=new Uint8Array(1024);palette.set([200,100,50,0],4)
    const files: {name:string;text?:()=>Promise<string>;arrayBuffer?:()=>Promise<ArrayBuffer>}[]=[]
    for(const [name,kind] of [['Novice_m','body'],['head_1_m','head'],['head_2_m','head']])files.push(
      {name:`${name}.json`,text:async()=>JSON.stringify({name,kind,indexed:{},sprites:[],actions:[{group:'idle',directions:[0],frames:[]}]})},
      {name:`${name}.png`},{name:`${name}.indices.png`})
    files.push({name:'head_head_1_m_2.pal',arrayBuffer:async()=>palette.buffer},
      {name:`base-${'a'.repeat(64)}.pal`,arrayBuffer:async()=>palette.buffer})
    const input=window.document.querySelector('input[type=file]')!;Object.defineProperty(input,'files',{value:files});input.dispatchEvent(new window.Event('change'))
    const sprite=window.document.querySelector<HTMLSelectElement>('#sprite')!,head=window.document.querySelector<HTMLSelectElement>('#head')!,dye=window.document.querySelector<HTMLSelectElement>('#hairDye')!
    await vi.waitFor(()=>expect(sprite.options.length).toBe(3))
    expect(window.document.querySelector('#loadErrors')!.textContent).toBe('')
    head.value='head_1_m';head.dispatchEvent(new window.Event('change'));dye.value='2';dye.dispatchEvent(new window.Event('change'))
    head.dispatchEvent(new window.Event('change'))
    expect(window.eval('dyeCalls')).toBe(1)
    expect(window.eval('readImages')).toEqual(['head_1_m.indices.png'])
    expect(window.eval('overlays[0]')).toEqual([200,100,50,255,0,0,0,0])
    head.value='head_2_m';head.dispatchEvent(new window.Event('change'));head.value='head_1_m';head.dispatchEvent(new window.Event('change'))
    expect(dye.value).toBe('base')
    expect(window.eval("spriteStore.get('head_1_m').image===spriteStore.get('head_1_m').original")).toBe(true)
    dye.value='2';dye.dispatchEvent(new window.Event('change'));expect(window.eval('dyeCalls')).toBe(2)
  }finally{window.close()}
})

it('offers hair dyes for a selected body/head but disables them when viewing a monster', async () => {
  const window = new Window()
  try {
    const html = readFileSync(new URL('../viewer/index.html', import.meta.url), 'utf8')
    window.document.write(html)
    // The rendering algorithm is tested against real index pixels separately; this test exercises selector wiring.
    window.eval('HTMLCanvasElement.prototype.getContext=()=>({}); requestAnimationFrame=()=>0; createImageBitmap=async()=>({width:1,height:1});')
    // happy-dom omits the browser's Option constructor used by the existing viewer.
    window.eval("Option=function(text,value){const option=document.createElement('option');option.text=text;option.value=value;return option}")
    window.eval(readFileSync(new URL('../viewer/palette.js', import.meta.url), 'utf8'))
    window.eval(/<script>([\s\S]+?)<\/script>/.exec(html)![1]!)
    const files: { name: string; text?: () => Promise<string>; arrayBuffer?: () => Promise<ArrayBuffer> }[] = []
    for (const [name,kind] of [['Novice_m','body'],['head_1_m','head'],['PORING','monster']]) {
      files.push({name:`${name}.json`,text:async()=>JSON.stringify({name,kind,indexed:{},sprites:[],actions:[{group:'idle',directions:[0],frames:[]}]})},
        {name:`${name}.png`},{name:`${name}.indices.png`})
    }
    files.push({name:'head_head_1_m_2.pal',arrayBuffer:async()=>new ArrayBuffer(1024)})
    const input = window.document.querySelector('input[type=file]')!
    Object.defineProperty(input,'files',{value:files})
    input.dispatchEvent(new window.Event('change'))
    const sprite = window.document.querySelector<HTMLSelectElement>('#sprite')!
    await vi.waitFor(()=>expect(sprite.options.length).toBe(3))
    const head = window.document.querySelector<HTMLSelectElement>('#head')!
    const dye = window.document.querySelector<HTMLSelectElement>('#hairDye')!
    head.value = 'head_1_m'
    head.dispatchEvent(new window.Event('change'))
    expect(dye.disabled).toBe(false)
    expect([...dye.options].map((option)=>option.value)).toContain('2')
    sprite.value = 'PORING'
    sprite.dispatchEvent(new window.Event('change'))
    expect(dye.disabled).toBe(true)
    expect(window.document.querySelector('#dyeInfo')!.textContent).toContain('no compatible palette')
  } finally { window.close() }
})
