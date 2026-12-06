import { mergeCatalogRows, type CatalogSnapshot } from '../shared/api'
import { loraFileKey } from './loraNames'
import { catalogText } from '../i18n/sections/catalog'
import {generationModelLabel, type ModelKey} from '../shared/generationModels'
import { CHECKPOINT_BASE, compatible } from '../shared/modelFamilies'
import { monitorCatalog, onCatalogChange } from '../shared/catalogSync'
import { isConnectionError, markFailure, markOnline, onRetryConnection } from './connection'
import { nextTick, reactive, watch } from 'vue'
import { read, act, counts, StudioRequestError, type RecordRow } from './workstation'
import { rows, recordsOf, row, names, metadata, imageUrl, externalUrl, setArtworkVersions, desk, fail, thumb, toGraph, sourceCode, statusCode, appearanceMap } from './production'
import { characterLoraStack, useCharactersStore } from './charactersStore'
import { useAssetsStore, type TrainAsset, type OutputBatch } from './assetsStore'
import { useDatasetsStore } from './datasetsStore'
import { useLorasStore } from './lorasStore'
import { useRefsStore, type RefWorkflow } from './refsStore'
import { useWorkflowsStore } from './workflowsStore'
import { useJobsStore,HARDWARE,type Job } from './jobsStore'
import type { JobGraph } from './jobGraph'
import { useGenerateStore, type Session } from './generateStore'
import { watchDownloads } from './downloadTasks'
export const graphs=reactive<Record<string,any>>({})
export const flowModes=reactive<Record<string,any>>({})
/** 可以拿來生成的 checkpoint（shared_models/checkpoints）：後端 checkpoints 操作回報，下載完成後跟著目錄一起更新 */
export interface CheckpointFile {
  /** shared_models/checkpoints 底下的相對路徑，送給排程的 checkpoint 參數 */
  id: string
  name: string
  file: string
  family: string
  variant: string | null
  size: number
  civitai: boolean
  page: string
  /** 本機的完整路徑（和參考資源的 availability.paths 同一種寫法） */
  path: string
}
export const checkpointFiles=reactive<CheckpointFile[]>([])
export const findCheckpoint=(id:string|undefined|null)=>id?checkpointFiles.find(c=>c.id===id):undefined
/** 參考圖上的模型對應到已安裝的 checkpoint：先找完全相符的檔案，再找替它下載的發布檔 */
export function checkpointForPaths(paths:string[]=[],alternates:string[]=[]){
 const norm=(v:string)=>v.replace(/\\/g,'/').toLowerCase()
 for(const list of [paths,alternates]){
   const wanted=new Set(list.map(norm))
   const found=checkpointFiles.find(c=>wanted.has(norm(c.path)))
   if(found)return found
 }
 return undefined
}
export const scoreKeys=['五官辨識度','髮型髮色','眼睛瞳孔','服裝','配件','比例','圖片品質']
import { splitTags } from './tags'
const tagList=(x:any):string[]=>Array.isArray(x)?x:splitTags(String(x||''))
const decode=(map:Record<string,string>,v:string,fallback:string)=>Object.keys(map).find(k=>map[k]===v)||fallback
const charName=(id:string)=>row(id)?.data.name||id
const ms=(r:RecordRow)=>r.created*1000
const reverseSource=(s:string)=>decode(sourceCode,s,'own') as TrainAsset['source']
const urlKey=(id:string)=>id?thumb(imageUrl(id)):0
const modelLabel = (key: ModelKey, checkpoint?: string) => (key as string) === 'upscale' ? '放大（不重畫）' : (key as string) === 'checkpoint' && checkpoint ? (findCheckpoint(checkpoint)?.name ?? String(checkpoint).split('/').pop()!.replace(/\.(safetensors|sft)$/i,'')) : generationModelLabel(key || 'anima')
const loraBaseLabel = (base:string) => base === 'krea2-turbo' ? 'Krea 2' : base === 'anima' ? 'Anima' : base
function numericStrength(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
const loraList=(p:any)=> (p.loras||[]).filter((x:any)=>x.enabled!==false).map((x:any)=>({name:x.name,weight:numericStrength(x.strength)??1,clip:numericStrength(x.clipStrength)??1}))
export function workflowParams(m:any){
  const s:Record<string,any>={}
  for(const [k,v] of Object.entries(m.settings||{}))s[k.split(" · #")[0].trim().toLowerCase()]??=v
  return {model:(m.models||[]).join(', '),loras:(m.loras||[]).map((v:any)=>({name:v.name,weight:numericStrength(v.model),clip:numericStrength(v.clip)})),sampler:s.sampler_name||s.sampler||'',scheduler:s.scheduler||'',steps:Number(s.steps||0),cfg:Number(s.cfg??s["cfg scale"]??s.cfgscale??s.scale??0),denoise:Number(s.denoise??s["denoising strength"]??1),width:Number(s.width||0),height:Number(s.height||0),seed:s.seed??s.noise_seed??0,positive:(m.positive||[]).join(', '),negative:(m.negative||[]).join(', ')}
}
/**
 * 工作流的模型載入節點是 CheckpointLoaderSimple、而且檔案就是某個已安裝的 checkpoint 時，認成那個 checkpoint。
 * 有多個載入節點、檔名對不上或對到多個檔案時不算數，沿用原本的分類（Krea／MOSS／Anima）。
 */
function flowCheckpoint(graph:any){
 const loaders=Object.values<any>(graph||{}).filter(n=>n?.class_type==='CheckpointLoaderSimple')
 const name=loaders.length===1?loaders[0].inputs?.ckpt_name:undefined
 if(typeof name!=='string'||!name)return undefined
 const norm=(v:string)=>v.replace(/\\/g,'/').toLowerCase()
 const exact=checkpointFiles.filter(c=>norm(c.id)===norm(name))
 if(exact.length===1)return exact[0]
 const base=norm(name).split('/').pop()
 const named=checkpointFiles.filter(c=>c.file.toLowerCase()===base)
 return named.length===1?named[0]:undefined
}
export function loadFlows(flows:any[]){
 for (const label of Object.keys(flowModes)) delete flowModes[label]
 const w=useWorkflowsStore().state,r=useRefsStore().state
 const ids=new Set(flows.map(f=>f.id))
 for (const id of Object.keys(w.extras)) if (!ids.has(id)) { delete w.extras[id]; delete graphs[id] }
 for (const key of Object.keys(w.defaults)) delete w.defaults[key]
 const groups:Record<string,string>={}
 for(const f of [...flows].sort((a,b)=>a.created-b.created)) groups[f.data.name]??=f.id
 const uses = new Map<string, number>()
 for (const job of recordsOf('job')) {
   const id = job.data.workflowId
   if (id) uses.set(id,(uses.get(id) || 0) + 1)
 }
 const entries=flows.map(f=>{
   const d=f.data,params=workflowParams(f.params),group=groups[d.name],key=d.name+' '+d.version
   const structure={techniques:f.techniques,base:'unet' as const,lora:params.loras.length>0}
   w.structures[f.fingerprint]=structure;graphs[f.id]=toGraph(f.graph)
   const checkpoint=flowCheckpoint(f.graph)
   flowModes[key]={model:checkpoint?'checkpoint':/krea/i.test(params.model)?'krea':/moss/i.test(params.model)?'moss':'anima',...(checkpoint?{checkpoint:checkpoint.id}:{}),mode:f.techniques.includes('inpaint')?'inpaint':f.techniques.includes('img2img')?'img2img':Object.values<any>(f.graph).some(n=>/reference/i.test(n.class_type))?'reference':'text',stage2:f.techniques.includes('hires'),id:f.id,params,imageSlots:f.imageSlots}
   flowModes[key].canEncodeSource = f.canEncodeSource
   w.extras[f.id]={group,format:d.format,origin:d.origin||'import',createdAt:f.created*1000,note:d.note||'',uses:uses.get(f.id) || 0,file:d.name+'.json',outputKey:key,params,samples:[]}
   if(d.default)w.defaults[group]=f.id
   return {id:f.id,name:d.name,version:d.version,fingerprint:f.fingerprint,setting:f.setting}
 })
 r.library.splice(0,r.library.length,...entries)
 counts.workflows=entries.length
}
let artItems:any[]=[],files:any[]=[],prefs:any={},ready=false
export const loraMetadata = (file:string) => prefs.lora?.[file] || {}
export function availableLoras(base: string | null, family?: string | null) {
 const owned = rows.value.filter(r => r.kind === 'lora' || r.kind === 'model')
 const registered = new Set(owned.map(r => r.data.registered))
 // 觸發詞跟著清單一起給助手：留著的 LoRA 要原樣保留它的觸發詞
 const triggers = new Map(owned.filter(r => r.data.trigger).map(r => [r.data.registered, String(r.data.trigger)]))
 // Anima 以後端的清單為準（animaReady）；舊服務沒有這個欄位時退回官方清單與登錄紀錄
 // 已下載的 checkpoint：LoRA 不必登錄，只要家族相容（判斷不出家族的也算）
 const ready = (f:any) => base === CHECKPOINT_BASE ? compatible(family, f.family)
   : base === 'Anima' && typeof f.animaReady === 'boolean' ? f.animaReady && f.base !== 'krea2-turbo' : (f.official || registered.has(f.id)) && loraBaseLabel(f.base) === base
 return files.filter(ready)
   .map(f => ({file: String(f.id), strength: Number(f.strength), clip: Number(f.clip), range: f.strengthRange as [number, number],
     ...(triggers.has(f.id) ? {trigger: triggers.get(f.id)} : {})}))
}
/** 已安裝的 LoRA 檔案（shared_models/loras 底下的相對路徑）；目錄還沒載入時回傳 undefined，找不到時回傳 null */
export function loraFileOf(file: string): { id: string; family?: string } | null | undefined {
 if (!files.length) return undefined
 const key = file.replace(/\\/g, '/').toLowerCase()
 return files.find(f => String(f.id).toLowerCase() === key) ?? null
}
/**
 * 這個檔案是不是後端會接受的 Anima LoRA：官方清單裡的，或登錄在資料庫的，而且檔案在本機。
 * 和後端 studio.py 的 anima_weights() 同一個條件，不看目錄上記的基底（那個欄位可以被改，也可能記錯）。
 * 目錄還沒載入時回傳 null，由後端決定。
 */
export function animaLoraRegistered(file: string): boolean | null {
 if (!files.length) return null
 const registered = new Set(rows.value.filter(r => r.kind === 'lora' || r.kind === 'model').map(r => r.data.registered))
 return files.some(f => f.id === file && f.base !== 'krea2-turbo' && (typeof f.animaReady === 'boolean' ? f.animaReady : f.official || registered.has(f.id)))
}
const assetWatches = new Map<string,{record:RecordRow; asset:TrainAsset; stop:()=>void}>()
const dirty=new Map<string,{timer:number; flush:()=>void}>()
function later(key:string,fn:()=>Promise<any>){
 const prev=dirty.get(key);if(prev)clearTimeout(prev.timer)
 const flush=()=>{dirty.delete(key);void serialize(key,fn)}
 dirty.set(key,{timer:window.setTimeout(flush,220),flush})
}
function flushChanges(){for(const item of [...dirty.values()]){clearTimeout(item.timer);item.flush()}}
window.addEventListener('visibilitychange',()=>{if(document.hidden)flushChanges()})
const saves=new Map<string,Promise<any>>()
export function serialize(key:string,fn:()=>Promise<any>) {
 const next=(saves.get(key)||Promise.resolve()).catch(()=>{}).then(fn)
 saves.set(key,next);next.catch(fail).finally(()=>{if(saves.get(key)===next)saves.delete(key)})
 return next
}
const assetDrafts = new Map<string,Partial<TrainAsset>>()
function assets() {
 const a=useAssetsStore().state
 const included = new Set(a.assets.filter(asset => asset.include).map(asset => asset.id))
 const images=recordsOf('image'),batches=new Map<string,OutputBatch>()
 const thumbnailUrl = (r: RecordRow) => r.data.thumb ? imageUrl(r.id) + '?field=thumb' : undefined
 for(const r of images.filter(r=>r.data.job)){
   const d=r.data,p=d.parameters||{},id=d.job
   if(!batches.has(id))batches.set(id,{id,character:charName(r.character),model:modelLabel(p.baseModel,p.checkpoint),workflow:p.workflowLabel||p.mode||'text',loras:loraList(p),sampler:p.sampler||'',steps:p.steps||0,cfg:p.cfg??0,prompt:p.prompt||'',negative:p.negative||'',createdAt:ms(r),images:[]})
   batches.get(id)!.images.push({id:r.id,batch:id,file:d.name,width:d.width,height:d.height,hue:0,art:urlKey(r.id),thumbnailUrl:thumbnailUrl(r),state:d.cull||'new',cullVersion:d.cullVersion||'',favorite:!!d.favorite,promoted:!!row(d.promoted),seed:p.seed??0})
 }
 a.batches=[...batches.values()]
 const keep = new Set<string>()
 a.assets=images.filter(r=>!r.data.job||r.status==='Approved'||r.data.included).map(r=>{
  keep.add(r.id)
  const existing = assetWatches.get(r.id)
  if (existing?.record === r && existing.asset.character === charName(r.character) && !assetDrafts.has(r.id)) return existing.asset
  existing?.stop()
  assetWatches.delete(r.id)
  const d=r.data,review=d.review||{}
  return {id:r.id,character:charName(r.character),file:d.name,width:d.width,height:d.height,hue:0,art:urlKey(r.id),thumbnailUrl:thumbnailUrl(r),source:reverseSource(d.source),medium:d.medium||null,origin:d.origin||'',license:d.license||'',status:decode(statusCode,r.status,'pending') as TrainAsset['status'],rating:d.rating||0,scores:scoreKeys.map(k=>review[k]||0),coreError:!!review.coreError,tags:tagList(d.tags),caption:d.caption||'',suggestion:d.suggestedCaption||'',favorite:!!d.favorite,include:included.has(r.id),validation:!!d.validation,addedAt:ms(r)}
 })
 for (const [id, entry] of assetWatches) {
   if (!keep.has(id)) { entry.stop(); assetWatches.delete(id) }
 }
 for(const asset of a.assets) {
   if (assetWatches.has(asset.id)) continue
   const original = row(asset.id)!
   const stored:Record<string,any> = {...original.data, status:original.status}
   const fields = () => ({status:statusCode[asset.status], rating:asset.rating,
     review:{...Object.fromEntries(scoreKeys.map((k,i)=>[k,asset.scores[i]])),coreError:asset.coreError},
     caption:asset.caption,tags:asset.tags.join(', '),favorite:asset.favorite,validation:asset.validation,
     medium:asset.medium,origin:asset.origin,license:asset.license})
   const snapshot = () => JSON.parse(JSON.stringify(fields())) as Record<string,any>
   let baseline = snapshot()
   Object.assign(asset, assetDrafts.get(asset.id))
   const stop = watch(fields, () => {
     editEpoch++
     const next = snapshot()
     later('asset:'+asset.id, async () => {
       const patch:Record<string,any> = {}, expectedFields:Record<string,any> = {}
       for (const key of Object.keys(next)) if (JSON.stringify(next[key]) !== JSON.stringify(baseline[key])) {
         patch[key] = next[key]; expectedFields[key] = stored[key] ?? null
       }
       if (!Object.keys(patch).length) return
       try {
         await act('review',{character:original.character, ids:[asset.id], ...patch, expectedFields})
         Object.assign(stored,patch); baseline = next
         assetDrafts.delete(asset.id)
       } catch (err) {
         const draft:Record<string,unknown> = {}
         for (const key of Object.keys(patch)) {
           const fields = key==='review' ? ['scores','coreError'] : [key]
           for (const field of fields) draft[field] = JSON.parse(JSON.stringify(asset[field as keyof TrainAsset]))
         }
         assetDrafts.set(asset.id,draft)
         void requestCatalog(['image']).catch(fail)
         throw err
       }
     })
   },{deep:true})
   assetWatches.set(asset.id,{record:original,asset,stop})
 }
 counts.assets=images.length;counts.generate=images.filter(r=>r.data.job).length
}
function characters(){
 const all=recordsOf('character')
 const state=useCharactersStore().state
 const drafts=state.characters.filter(c=>c.id.startsWith('new-') && !all.some(r=>r.id===c.id))
 const imagesByCharacter = new Map<string,RecordRow[]>()
 for (const image of recordsOf('image')) {
   const group = imagesByCharacter.get(image.character)
   if (group) group.push(image)
   else imagesByCharacter.set(image.character,[image])
 }
 state.characters=all.map(r=>{
  const d = r.data
  const mine = imagesByCharacter.get(r.id) || []
  const visible = mine.filter(x => x.data.cull !== 'trash' && x.status !== 'Rejected')
  // 使用者設定的立繪優先。還沒設定時才補一張，而且一律取最早的圖，新產生的圖不會把立繪換掉。
  const earliest = (list: typeof mine) => list.reduce<(typeof mine)[number] | undefined>((a, b) => !a || b.created < a.created ? b : a, undefined)
  const portrait = mine.find(x => x.id === d.portraitId)
    ?? earliest(visible.filter(x => !x.data.job))
    ?? earliest(visible.filter(x => x.data.favorite || x.data.cull === 'keep'))
    ?? earliest(visible)
  const id = portrait?.id ?? ''
  const portraitRatio = portrait?.data.width && portrait.data.height ? portrait.data.width / portrait.data.height : undefined
  const focus = d.portraitId === id && d.portraitFocus && Number.isFinite(d.portraitFocus.x) && Number.isFinite(d.portraitFocus.y) ? { x: d.portraitFocus.x, y: d.portraitFocus.y } : undefined
  return {id:r.id,name:d.name,game:d.game,trigger:d.trigger,tags:tagList(d.tags),corePrompt:d.core||'',outfitPresets:d.outfitPresets,negative:d.negative||'',bodyPromptPosition:d.bodyPromptPosition,kreaLoras:characterLoraStack(d.generationLoras?.['krea2-turbo']),appearance:Object.fromEntries(Object.entries(appearanceMap).map(([k,v])=>[k,d[v]||''])) as any,source:d.source||'',hue:0,art:urlKey(id),portraitRatio,portraitFocus:focus,favorite:!!d.favorite,updatedAt:d.updatedAt||ms(r),...(d.desktopWork?{work:true}:{}),...(d.desktopMixed?{mixed:true}:{})}
 })
 state.characters.push(...drafts)
 names.splice(0,names.length,...all.map(r=>r.data.name));counts.characters=all.length
}
function snapshots(){
 useDatasetsStore().state.snapshots=recordsOf('snapshot').map(r=>{
 const d=r.data;return {id:r.id,name:d.name,kind:d.kind||'character',subject:d.subject||charName(r.character),trigger:d.trigger,createdAt:ms(r),train:d.train,val:d.count-d.train,repeats:Object.fromEntries(Object.entries(sourceCode).map(([k,v])=>[k,d.weights?.[v]||1])) as any,nearDupes:d.nearDupes||0,lowRes:d.lowRes||0}
 })
}
function loras(){
 const out:any[]=[],all=rows.value
 const registered = new Map<string,RecordRow>()
 const uses = new Map<string,Set<string>>()
 const filesByJob = new Map<string,Set<string>>()
 for (const record of all) {
   const file = loraFileKey(record.data.registered || '')
   if (file && ['model','lora'].includes(record.kind) && !registered.has(file)) registered.set(file,record)
   if (record.kind !== 'job' || record.data.task !== 'generate') continue
   const names = new Set<string>(jobLoraUsage(record))
   filesByJob.set(record.id,names)
   for (const name of names) {
     if (!uses.has(name)) uses.set(name,new Set())
     uses.get(name)!.add(record.id)
   }
 }
 const imagesByFile = new Map<string,RecordRow[]>()
 for (const image of all) if (image.kind === 'image') {
   const names = new Set(filesByJob.get(image.data.job))
   const sample = row(image.data.sampleModel)
   const sampleKey = loraFileKey(sample?.data.registered || '')
   if (sample && registered.get(sampleKey)?.id === sample.id) names.add(sampleKey)
   for (const name of names) {
     if (!imagesByFile.has(name)) imagesByFile.set(name,[])
     imagesByFile.get(name)!.push(image)
   }
 }
 for(const f of files){
  const fileKey=loraFileKey(f.id)
  const reg=registered.get(fileKey)
  const d=reg?.data||{},cfg=d.config||{},edit=prefs.lora?.[f.id]||{},key=encodeURIComponent(f.id)
  const usesCount = uses.get(fileKey)?.size ?? 0
  const samples = (imagesByFile.get(fileKey) || []).map(r=>({id:r.id,hue:0,seed:urlKey(r.id),width:r.data.width,height:r.data.height,strength:loraList(r.data.parameters||{}).find((l:any)=>loraFileKey(l.name || '',r.data.parameters?.baseModel || row(r.data.job)?.data.baseModel)===fileKey)?.weight||0,prompt:r.data.parameters?.prompt||''}))
  const own=reg?.kind==='model',parent=row(d.snapshot)
  // 使用者指定的封面優先（圖還在才用），否則用第一張效果圖
  const cover=edit.cover&&row(edit.cover)?edit.cover:''
  out.push({id:key,name:d.name||f.id.split('/').pop().replace(/\.safetensors$/i,''),type:own?'character':null,base:loraBaseLabel(f.base),family:f.family||'unknown',own,author:null,source:d.source||'',license:d.license||'',triggers:d.trigger?[d.trigger]:[],strength:f.strength,strengthRange:f.strengthRange,clip:f.clip,tags:[],note:'',favorite:false,organized:!!(reg||f.official),hue:0,seed:cover?urlKey(cover):samples[0]?.seed||0,addedAt:f.created*1000,uses:usesCount,versions:[{id:reg?.id||key,name:edit.sourceVersion||d.version||d.name||'v1',file:f.id,aliases:[...new Set<string>([...(f.aliases||[]),...(edit.sourceAliases||[])])],size:f.size/1048576,hash:edit.hash||d.sha256||f.sha256,createdAt:f.created*1000,steps:cfg.steps}],current:reg?.id||key,preview:null,...edit,samples,training:own?{dataset:parent?.data.name||'',trainImages:parent?.data.train||0,valImages:(parent?.data.count||0)-(parent?.data.train||0),rank:cfg.rank,alpha:cfg.alpha,learningRate:cfg.lr,steps:cfg.steps,epochs:cfg.epochs||0,batch:cfg.batch||1,resolution:cfg.resolution||512,optimizer:cfg.optimizer||'AdamW',scheduler:cfg.scheduler||'constant',precision:cfg.precision||'bf16',duration:cfg.elapsed||0,loss:(cfg.losses||[]).map((x:any)=>typeof x==='number'?x:Array.isArray(x)?x[1]:x?.loss).filter(Number.isFinite)}:undefined})
 }
 const result:any[]=[];const groups=new Map<string,any>()
 const rootOf=(id:string):string=>{const seen=new Set<string>();let r=row(id)
  while(r&&!seen.has(r.id)){seen.add(r.id);const parent=r.data.checkpointOf||r.data.parent;if(!parent||!row(parent))break;r=row(parent)}return r?.id||id}
 for(const l of out.sort((a,b)=>a.addedAt-b.addedAt)){
  const version=l.versions[0];if(!l.own||!row(version.id)){result.push(l);continue}
  const k=rootOf(version.id),group=groups.get(k)
  if(!group){groups.set(k,l);result.push(l);continue}
  group.versions.push(...l.versions);group.samples.push(...l.samples);group.uses+=l.uses
  group.current=prefs.lora?.[decodeURIComponent(group.id)]?.current||version.id
 }
 for(const group of result.filter(l=>l.own)){
   const versions=[...group.versions]
   for(const v of versions){const d=row(v.id)?.data;if(!d)continue
    for(const file of d.checkpoints||[]){
      if(file===d.path.split('/').pop() || versions.some(x=>row(x.id)?.data.path===d.path.slice(0,d.path.lastIndexOf('/')+1)+file))continue
      group.versions.push({id:'ckpt:'+v.id+':'+file,file,name:file.replace(/\.safetensors$/i,''),hash:'',size:0,createdAt:v.createdAt,checkpoint:true,parent:v.id})
    }
   }
 }
 useLorasStore().state.loras=result;counts.lora=result.length
}
function references(){
 const r=useRefsStore().state
 const workflows: RefWorkflow[] = []
 const seen = new Set<string>()
 const saved = new Set(r.library.map(flow => flow.fingerprint))
 r.arts=artItems.map(d=>{
 const path:string[]=d.id.split('/'),file=path.pop()!,p=workflowParams(d),fp=d.fingerprint||''
 if (fp && !seen.has(fp)) {
   seen.add(fp)
   workflows.push({id:fp,name:prefs.family?.[fp]?.name||d.label||null,saved:saved.has(fp),techniques:d.techniques,base:'unet',lora:!!p.loras.length,nodeCount:d.nodeCount||0,graph:toGraph(d.miniGraph)})
 }
 return {id:d.id,file,folder:path,format:d.format||'PNG',width:d.width||1,height:d.height||1,hue:0,seed:thumb(externalUrl(d.id,'thumb')),thumb:externalUrl(d.id,'thumb'),color:typeof d.color==='string'&&/^#[0-9a-f]{6}$/.test(d.color)?d.color:undefined,favorite:!!prefs.reference?.[d.id]?.favorite,addedAt:d.modified*1000,meta:fp||p.positive||p.negative||p.model||p.loras.length||Object.keys(d.settings||{}).length?{...p,sampleWidth:p.width,sampleHeight:p.height,models:d.models||[],availability:d.availability,workflow:fp,setting:d.setting||'',seed:p.seed,triggers:d.triggers||[],hasCanvas:d.formats?.includes('workflow'),hasApi:d.formats?.includes('prompt')}:null}
 });r.workflows=workflows;counts.references=r.arts.length
}
function jobRow(r:RecordRow):Job {
 const d=r.data
 return {id:r.id,type:d.task,mode:d.mode||'',character:charName(r.character),model:modelLabel(d.baseModel,d.checkpoint),workflow:d.workflowLabel||d.mode||d.task,loras:loraList(d),status:(r.status==='interrupted'?'stopped':r.status) as Job['status'],createdAt:ms(r),step:d.step||0,total:d.totalSteps||d.steps||0,elapsed:d.elapsed||0,vramPeak:d.peakVramMiB||0,seed:d.seed??0,cfg:d.cfg??0,sampler:d.sampler||'',width:d.width||0,height:d.height||0,prompt:d.prompt||'',outputs:Array.isArray(d.result)?d.result.length:0,hue:0,nodes:[],links:[],node:d.node,error:d.error,train:d.task==='train'?{epoch:d.epoch||0,epochs:d.epochs||0,lr:d.currentLR||d.lr||0,loss:(d.losses||[]).map((v:any)=>Array.isArray(v)?v[1]:v?.loss??v).filter(Number.isFinite)}:undefined}
}
async function jobs(){
 const state=useJobsStore().state;const list=recordsOf('job').map(jobRow)
 const running=list.find(j=>j.status==='running')||null
 if(running&&running.type==='generate'){
  let graph=graphs[running.id]
  if(!graph?.nodes.length)graph=graphs[running.id]=toGraph(await desk('jobGraph',{id:running.id}))
  const d=row(running.id)!.data
  running.nodes=graph.nodes.map((n:any)=>({...n,time:d.nodeSeconds?.[n.id]||0,preview:d.preview&&n.id===String(d.node)?'image':undefined,state:n.id===String(d.node)?'running':(d.completedNodes||[]).includes(n.id)?'done':'pending',value:n.id===String(d.node)?d.step||0:0,max:d.totalSteps||1}))
  running.links=graph.links
 }
 state.running=running;state.queue=list.filter(j=>j.status==='queued').reverse();state.history=list.filter(j=>!['queued','running'].includes(j.status));counts.jobs=list.length
}
// Persist authored conversation state. Progress, image handles and culling are projections of records.
function sessionValue(session: Session) {
  const value: Session = JSON.parse(JSON.stringify(session))
  value.thinking = false
  for (const round of value.rounds) for (const image of round.images) if (image.jobId) {
    Object.assign(image, {id:image.jobId, art:0, done:false, progress:0, kept:false})
    delete image.jobStatus
    delete image.failure
  }
  return {session:value}
}
let hydrating = false
let editEpoch = 0
const serverValues = new Map<string, any>()
const localValues = new Map<string,string>()
const gstate = () => useGenerateStore().state
function documents() {
  const g = gstate()
  return new Map<string,any>([
    ...[g.draft,...g.sessions].map(s => ['sessions/'+s.id,sessionValue(s)] as [string,any]),
    ['templates/all',{items:g.templates}], ['assistants/all',{items:g.assistants}],
  ])
}
function applyDocuments(initial: boolean) {
  const g = gstate()
  hydrating = true
  try {
    for (const [kind, entries] of Object.entries<any>({sessions:prefs.sessions||{},templates:prefs.templates||{},assistants:prefs.assistants||{}})) {
      for (const [id, value] of Object.entries<any>(entries)) {
        const key = kind+'/'+id
        if (JSON.stringify(serverValues.get(key)) === JSON.stringify(value)) continue
        const session = id === 'draft' ? g.draft : g.sessions.find(x=>x.id===id)
        if (kind === 'sessions') {
          if (session?.thinking || useGenerateStore().submitting.has(id)) continue
          const saved = JSON.parse(JSON.stringify(value.session)) as Session
          saved.thinking = false
          if (session) {
            for (const field of Object.keys(session)) if (!(field in saved)) delete (session as any)[field]
            Object.assign(session, saved)
          } else g.sessions.push(saved)
        } else if (kind === 'assistants') g.assistants = JSON.parse(JSON.stringify(value.items))
        else g.templates = JSON.parse(JSON.stringify(value.items))
        serverValues.set(key, value)
      }
    }
    for (const session of [...g.sessions]) {
      const key = 'sessions/'+session.id
      if (serverValues.has(key) && !prefs.sessions?.[session.id]) {
        g.sessions = g.sessions.filter(x => x.id !== session.id)
        serverValues.delete(key)
        if (g.activeId === session.id) g.activeId = null
      }
    }
    if (initial) {
      const selected = sessionStorage.getItem('studio-generation-session')
      if (g.sessions.some(s=>s.id === selected)) g.activeId = selected
      if (!prefs.assistants?.all) g.assistants = g.assistants.map(a=>({...a,connected:false}))
    }
    localValues.clear()
    for (const [key,value] of documents()) localValues.set(key,JSON.stringify(value))
  } finally { hydrating = false }
}
function trackSessions(){
 const g = gstate()
 applyDocuments(true)
 watch(()=>g.activeId, id=>{
   if (id) sessionStorage.setItem('studio-generation-session',id)
   else sessionStorage.removeItem('studio-generation-session')
 })
 watch(() => [...documents()].map(([key,value])=>[key,JSON.stringify(value)] as const), entries=>{
   if (hydrating) return
   const keys = new Set(entries.map(([key])=>key))
   for (const [key,json] of entries) {
     if (localValues.get(key) === json) continue
     localValues.set(key,json); editEpoch++
     const [kind,id] = key.split('/')
     later(key, async () => {
       const patch = JSON.parse(json)
       const base = serverValues.get(key) || {}
       try {
         await metadata(kind,id,patch,{base})
         serverValues.set(key,patch)
       } catch (err) {
         // Preserve a conflicting conversation as an independent draft; a deleted ID must stay deleted.
         if (kind === 'sessions' && err instanceof StudioRequestError && err.status === 409) {
           const copy = patch.session
           copy.id = crypto.randomUUID(); copy.title = (copy.title || catalogText.value.conversation) + catalogText.value.conflict
           delete copy.pendingRound
           g.sessions.push(copy)
         }
         if (err instanceof StudioRequestError && err.status === 409) window.dispatchEvent(new Event('studio-refresh'))
         throw err
       }
     })
   }
   for (const key of [...localValues.keys()]) if (!keys.has(key)) {
     localValues.delete(key); editEpoch++
     const entry = dirty.get(key)
     if (entry) { clearTimeout(entry.timer); dirty.delete(key) }
     void serialize(key,async () => {
       try { await desk('removeSession',{id:key.slice(9), base:serverValues.get(key)||{}}); serverValues.delete(key) }
       catch (err) { serverValues.delete(key); window.dispatchEvent(new Event('studio-refresh')); throw err }
     }).catch(()=>{})
   }
 })
}
// Sampling nodes contribute their configured steps; the other graph nodes count once.
function workflowProgress(job: RecordRow, graph?: JobGraph) {
 if (!graph?.nodes.length) return 0
 const data = job.data
 const completed = new Set((data.completedNodes || []).map(String))
 let total = 0
 let finished = 0
 for (const node of graph.nodes) {
   const steps = node.kind === 'sampling' && node.widgets.find(([name]) => name === 'steps')
   const weight = Math.max(1, Number(steps && steps[1]) || 1)
   total += weight
   if (completed.has(node.id)) finished += weight
   else if (node.id === String(data.node) && node.id === String(data.progressNode) && data.totalSteps > 0) {
     finished += weight * Math.min(1, Math.max(0, data.step / data.totalSteps))
   }
 }
 // Keep the last percent for importing the completed output into the studio.
 return Math.min(.99, finished / total)
}
const claimingReviews = new Set<string>()
/**
 * 只讀進度的輪詢看到任務完成時，成品圖片紀錄要等下一次同步才進目錄。
 * 這段期間的成品 ID 記在這裡，避免把剛完成的圖誤判成「成品已移除」。
 */
const awaitingOutputs = new Set<string>()
function rounds(){
 const g=useGenerateStore().state
 for(const s of [g.draft,...g.sessions] as Session[])for(const r of s.rounds)for(const im of r.images){
 const job=im.jobId && row(im.jobId)
 if (!job) {
   if (im.jobId && im.done) { im.done=false; im.art=0; im.failure=catalogText.value.removed }
   continue
 }
 const wasPending = im.jobStatus === 'running' || im.jobStatus === 'queued'
 im.jobStatus=job.status
 const id=job.data.result?.[0],out=row(id)
 if (!out && id && awaitingOutputs.has(id)) { im.progress=.99; continue }
 if (out && wasPending) r.feedback.open=true
 if(out && !['cancelled','failed','stopped','interrupted'].includes(job.status) && im.failure) delete im.failure
 if(out&&im.id!==id){im.id=id;im.art=urlKey(id);im.done=true;im.progress=1;im.seed=job.data.seed??im.seed}
 else if(out){im.art=urlKey(id);im.done=true;im.progress=1}
 else if (job.status === 'done' || job.status === 'completed') {
   im.done=false; im.kept=false; im.art=0; im.progress=0; im.failure=catalogText.value.removed
 }
 else if(['cancelled','failed','stopped','interrupted'].includes(job.status)){
   const message=job.data.error||job.status
   // 只在這次看著任務從排隊或執行中轉為失敗時跳提示；重新整理或開啟頁面時讀到的舊失敗只標在該張圖上
   if(im.failure!==message){im.failure=message;if(wasPending)fail(message)}
 }
 else if(job.status === 'running') im.progress=workflowProgress(job, graphs[job.id])
 else if(job.status === 'queued') im.progress=0
 }
 for (const session of g.sessions) {
   if (session.thinking) continue
   const round = session.rounds.find(r=>r.reviewRequest && !r.reviewed && r.images.length && r.images.every(im=>im.done || im.failure || im.jobStatus==='completed'))
   if (round) {
     const key=session.id+'/'+round.id
     if (claimingReviews.has(key)) continue
     claimingReviews.add(key)
     void desk('claimRoundReview',{session:session.id, round:round.id}).then(claimed => {
       if (claimed && session.rounds.includes(round)) {
         round.reviewed=true
         useGenerateStore().reviewRound(session,round,round.reviewRequest!)
       }
     }).catch(fail).finally(()=>claimingReviews.delete(key))

   }
 }
}
let savedFlows:any[] = []
let cursor = ''
const signatures = new Map<string,string>()
const pendingDomains = new Set<string>()
let refreshing:Promise<void> | undefined
function jobLoraUsage(job: RecordRow) {
  return job.data.task === 'generate' ? loraList(job.data).map((l: {name:string}) => loraFileKey(l.name || '', job.data.baseModel)) : []
}
async function updateCatalog(domains:Set<string>) {
  await nextTick()
  await flushStudioChanges().catch(fail)
  const epoch = editEpoch
  const full = domains.has('*')
  const has = (...keys:string[]) => full || keys.some(k=>domains.has(k))
  const needMeta = full || [...domains].some(k=>k.startsWith('meta.') && !['meta.characterTest','meta.roundReceipt','meta.reviewClaim'].includes(k))
  const needFiles = has('lora','model','loraFiles')
  const needArt = has('artFiles','loraFiles','lora','model')
  const needFlows = has('workflow')
  const recordKinds = [...domains].filter(key => !key.startsWith('meta.') && !['artFiles','loraFiles','galleries','diagnostics','*','records','progress'].includes(key))
  const readAll = full || domains.has('records')
  const progressOnly = domains.has('progress') && !readAll && !recordKinds.length
  if (domains.has('progress') && !progressOnly && !recordKinds.includes('job')) recordKinds.push('job')
  const query = new URLSearchParams({scope:progressOnly ? 'activeJobs' : 'all'})
  if (progressOnly) query.set('previous',useJobsStore().state.running?.id || '')
  for (const kind of recordKinds) query.append('kind',kind)
  // Older services return an array and continue to use kind-filtered reads.
  const sync = !progressOnly && (readAll || Boolean(cursor))
  const recordQuery = sync ? new URLSearchParams({scope:'all',sync:'1'}) : query
  if (sync && cursor) recordQuery.set('since',cursor)
  const [response,m,f,arts,flows,ckpts] = await Promise.all([
    readAll || progressOnly || recordKinds.length ? bootStep('records', read<RecordRow[] | CatalogSnapshot>('/api/records?' + recordQuery)) : undefined,
    needMeta ? bootStep('state', desk('state')) : undefined, needFiles ? bootStep('loras', desk('loras')) : undefined,
    needArt ? bootStep('references', desk('references')) : undefined, needFlows ? bootStep('workflows', desk('flowList')) : undefined,
    // 已下載的 checkpoint 和 LoRA 檔案一起更新；讀不到（例如舊版服務）時沿用上一次的清單
    needFiles ? desk('checkpoints').catch(() => undefined) as Promise<CheckpointFile[] | undefined> : undefined,
  ])
  if (epoch !== editEpoch) {
    for (const key of domains) pendingDomains.add(key)
    return
  }
  let records = rows.value
  const changed = new Set<string>()
  const snapshot = response && !Array.isArray(response) ? response : undefined
  const incoming = Array.isArray(response) ? response : undefined
  if (snapshot) {
    if (snapshot.reset) {
      for (const r of records) changed.add(r.kind)
      for (const r of snapshot.records) changed.add(r.kind)
    } else if (snapshot.records.length || snapshot.deleted.length) {
      for (const id of snapshot.deleted) {
        const old = row(id)
        if (old) changed.add(old.kind)
      }
      for (const r of snapshot.records) {
        const old = row(r.id)
        if (old && old.kind !== r.kind) changed.add(old.kind)
        if (r.kind === 'job' && old && JSON.stringify(jobLoraUsage(old)) !== JSON.stringify(jobLoraUsage(r))) changed.add('jobLoras')
        if (r.kind !== 'job' || !old || old.character !== r.character || old.data.workflowId !== r.data.workflowId) changed.add(r.kind)
      }
    }
    records = mergeCatalogRows(records, snapshot)
  } else if (incoming) {
    const kinds = new Set(recordKinds)
    if (progressOnly) {
      const updates = new Map(incoming.filter(r=>r.kind==='job').map(r=>[r.id,r]))
      for (const r of rows.value) {
        if (r.kind === 'job' && ['queued','running'].includes(r.status) && !updates.has(r.id)) pendingDomains.add('job')
      }
      for (const job of updates.values()) {
        const previous = row(job.id)
        if (previous && JSON.stringify(jobLoraUsage(previous)) !== JSON.stringify(jobLoraUsage(job))) changed.add('jobLoras')
        if (!previous || previous.character !== job.character || previous.data.workflowId !== job.data.workflowId) changed.add('job')
        const missing = Array.isArray(job.data.result) ? job.data.result.filter((id:string)=>!row(id)) : []
        if (missing.length) { pendingDomains.add('image'); for (const id of missing) awaitingOutputs.add(id) }
      }
      records = [...updates.values(),...records.filter(r=>!updates.has(r.id))].sort((a,b)=>b.created-a.created)
    } else {
      records = readAll ? incoming : [...records.filter(r=>!kinds.has(r.kind)), ...incoming.filter(r=>kinds.has(r.kind))]
        .sort((a,b)=>b.created-a.created)
    }
  }
  if (incoming) for (const kind of ['character','image','snapshot','lora','model','workflow','job']) {
    if (!readAll && !recordKinds.includes(kind)) continue
    const list = records.filter(r=>r.kind===kind)
    const signature = JSON.stringify(kind==='job' ? list.map(r=>[r.id,r.character,r.data.workflowId,jobLoraUsage(r)]) : list)
    if (signatures.get(kind)!==signature) changed.add(kind)
    signatures.set(kind,signature)
  }
  rows.value = records
  // 讀過圖片紀錄後，還找不到的成品才算真的被移除
  if (!progressOnly && (snapshot || readAll || recordKinds.includes('image'))) awaitingOutputs.clear()
  if (m) prefs=m
  if (f) files=f
  if (arts) { artItems=arts; setArtworkVersions(arts) }
  if (flows) savedFlows=flows
  const checkpointsChanged = Array.isArray(ckpts) && JSON.stringify(ckpts) !== JSON.stringify(checkpointFiles)
  if (checkpointsChanged) checkpointFiles.splice(0, checkpointFiles.length, ...ckpts!)
  if (full || changed.has('character') || changed.has('image') || has('image') && assetDrafts.size) { characters(); assets() }
  if (full || changed.has('snapshot') || changed.has('character')) snapshots()
  if (needFiles || needMeta && has('meta.lora') || ['job','jobLoras','model','image','lora'].some(k=>changed.has(k))) loras()
  // 已存工作流認不認得成某個 checkpoint 要看已安裝的檔案：清單變了也重新分類
  if (needFlows || changed.has('job') || checkpointsChanged) loadFlows(savedFlows)
  if (needArt || needFlows || has('meta.reference','meta.family')) references()
  // A worker can finish between polls, or an older client can write without a browser notification.
  if (!needFiles && (changed.has('model') || changed.has('lora'))) pendingDomains.add('loraFiles')
  if (!needFlows && changed.has('workflow')) pendingDomains.add('workflow')
  if (!ready) {
    trackSessions(); ready=true
    for(const session of gstate().sessions) useGenerateStore().recoverSubmission(session)
  } else if (needMeta) applyDocuments(false)
  for (const session of [gstate().draft,...gstate().sessions]) {
    const recipe=session.recipe
    if (!recipe.workflowId) recipe.workflowId=flowModes[recipe.workflow]?.id
    if (recipe.workflowId) {
      const label=Object.keys(flowModes).find(key=>flowModes[key].id===recipe.workflowId)
      if (label) recipe.workflow=label
    }
  }
  const jobsUpdated = progressOnly || changed.has('character') || changed.has('job') ||
    (snapshot ? snapshot.records.some(r=>r.kind==='job') : recordKinds.includes('job'))
  if (full || jobsUpdated) await jobs()
  if (full || jobsUpdated || needMeta || changed.has('image')) rounds()
  if (snapshot) cursor = snapshot.cursor
  else if (incoming && !progressOnly) cursor = ''
}
function requestCatalog(domains:readonly string[]):Promise<void> {
  for (const domain of domains) pendingDomains.add(domain)
  if (!refreshing) refreshing = (async () => {
    while (pendingDomains.size) {
      const batch = new Set(pendingDomains)
      pendingDomains.clear()
      try { await updateCatalog(batch) }
      catch(err) { for (const key of batch) pendingDomains.add(key); throw err }
    }
  })().finally(()=>{refreshing=undefined})
  return refreshing
}
export const refreshCatalog = (full=true) => requestCatalog([full ? '*' : 'records'])

export async function flushStudioChanges() {
 do {
   await nextTick()
   flushChanges()
   await Promise.all([...saves.values()])
   await nextTick()
 } while (dirty.size || saves.size)
 return true
}
/** 啟動時的每一步，給啟動畫面顯示「正在載入什麼」 */
export type BootStep = 'connect' | 'records' | 'state' | 'loras' | 'references' | 'workflows' | 'prepare'
/** 步驟開始（done 為 false）與完成（done 為 true，count 是讀到的筆數，算得出來才有） */
export type BootReport = (step: BootStep, done: boolean, count?: number) => void
let bootReport: BootReport | null = null
/** 只在 initialize 期間回報；平常的同步不經過這裡 */
function bootStep<T>(step: BootStep, work: Promise<T>): Promise<T> {
  const report = bootReport
  if (!report) return work
  report(step, false)
  return work.then(value => {
    const records = (value as { records?: unknown } | null)?.records
    report(step, true, Array.isArray(value) ? value.length : Array.isArray(records) ? records.length : undefined)
    return value
  })
}
export async function initialize(report?: BootReport){
 Object.assign(window,{studioFlush:flushStudioChanges})
 bootReport = report ?? null
 try {
   await bootStep('connect', desk('catalogVersions'))
   await refreshCatalog()
   report?.('prepare', false)
 } finally { bootReport = null }
 onCatalogChange(domains=>{ void requestCatalog(domains).catch(fail) })
 const state=useJobsStore().state;state.hw={gpu:[],ram:[],vram:[]}
 let lastHw=0, busy=false
 async function tick(refreshJobs: boolean) {
   if (busy) return
   busy=true
   try {
     if (refreshJobs || pendingDomains.size) await requestCatalog(refreshJobs ? ['progress'] : [])
     if(location.hash.startsWith('#/jobs')&&Date.now()-lastHw>5000){
       lastHw=Date.now();const hw=await desk('hardware');Object.assign(HARDWARE,{vramTotal:hw.vramTotal,ramTotal:hw.ramTotal})
       for(const k of ['gpu','vram','ram'] as const){state.hw[k].push(hw[k]);if(state.hw[k].length>44)state.hw[k].shift()}
     }
   } catch(err) { console.error(err) } finally { busy=false }
 }
 let previous = 0
 markOnline()
 const monitor = monitorCatalog((active, hasVersions)=>{
   void tick(!(cursor && hasVersions) && (active > 0 || previous > 0))
   previous = active
 }, (reachable, error)=>{ if (reachable || !isConnectionError(error)) markOnline(); else markFailure() })
 onRetryConnection(monitor.retry)
 window.setInterval(()=>void tick(false),8000)
 window.addEventListener('studio-refresh',()=>refreshCatalog().catch(fail))
 // 參考資源的下載完成時，不論停在哪個畫面都重新整理一次安裝狀態
 watchDownloads(() => refreshCatalog())
}
