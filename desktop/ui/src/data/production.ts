import { catalogText } from '../i18n/sections/catalog'
import { computed, reactive, shallowRef } from 'vue'
import { act, read, type RecordRow } from './workstation'
import type { JobGraph, JobNode, PinType } from './jobGraph'

export const rows = shallowRef<RecordRow[]>([])
const byId = computed(() => new Map(rows.value.map(r => [r.id, r])))
const byKind = computed(() => {
  const groups = new Map<string, RecordRow[]>()
  for (const record of rows.value) {
    const group = groups.get(record.kind)
    if (group) group.push(record)
    else groups.set(record.kind, [record])
  }
  return groups
})
export const recordsOf = (kind: string) => byKind.value.get(kind) ?? []
export const row = (id: string) => byId.value.get(id)
export const owner = (id: string) => row(id)?.character || ''
export const desk = (op: string, data: Record<string,any> = {}) => act('desktop',{op,...data})
export const metadata = (kind: string,id: string,patch:object, extra:object={}) => desk('meta',{kind,id,patch,...extra})
export const jobAction = (op:string,id:string) => act(op,{id,character:owner(id)})
export const reload = () => window.dispatchEvent(new Event('studio-refresh'))
export const fail = (err:unknown) => window.dispatchEvent(new CustomEvent('studio-error',{detail:String(err)}))
const pictures = new Map<number,string>()
const handles = new Map<string,number>()
// 不重用已釋放的編號，舊畫面的圖片不應指向後來加入的作品。
let nextHandle = -1
export function thumb(url:string) {
  if (!url) return 0
  if (!handles.has(url)) { const id=nextHandle--;handles.set(url,id);pictures.set(id,url) }
  return handles.get(url)!
}
export function photo(key:number) { return pictures.get(key) }
export function forgetImage(id: string) {
  const url = imageUrl(id)
  const handle = handles.get(url)
  if (handle === undefined) return
  handles.delete(url)
  pictures.delete(handle)
}
/**
 * 小格子用的圖：工作站圖片有縮圖（最大 400px）就改用縮圖，參考作品改用縮圖端點，其餘照原網址。
 * 原圖多是 4K PNG，畫在一兩百像素的格子裡時，瀏覽器每張都要先解碼整張原圖（一張約 70ms），整頁會停格。
 */
export const smallPhoto = (key:number) => smallUrl(pictures.get(key))
export function smallUrl(url?:string) {
  const id = url && /^\/files\/([^/?]+)$/.exec(url)?.[1]
  if (id) return row(decodeURIComponent(id))?.data.thumb ? url + '?field=thumb' : url
  return url?.startsWith('/api/artworks/image?') ? url.replace('/api/artworks/image?', '/api/artworks/thumb?') : url
}
export const imageUrl=(id:string) => '/files/'+encodeURIComponent(id)
export function jobPreviewUrl(id?: string) {
  const job = id ? row(id) : undefined
  if (job?.status !== 'running' || !job.data.preview) return undefined
  return imageUrl(job.id) + '?field=preview&t=' + encodeURIComponent(job.data.previewTime ?? '')
}
const artworkVersions = reactive(new Map<string,string>())
export function setArtworkVersions(items: {id:string; version?:string; modified:number}[]) {
  const current = new Set(items.map(item=>item.id))
  for (const id of artworkVersions.keys()) if (!current.has(id)) { artworkVersions.delete(id); delete refDetails[id] }
  for (const item of items) {
    const version = item.version || String(item.modified)
    if (artworkVersions.get(item.id) !== version) { artworkVersions.set(item.id,version); delete refDetails[item.id] }
  }
}
export const externalUrl=(id:string,part='image') => '/api/artworks/'+part+'?name='+encodeURIComponent(id)+'&v='+encodeURIComponent(artworkVersions.get(id)||'')
export const refDetails=reactive<Record<string,any>>({})
export async function loadDetail(id:string) {
  if (!refDetails[id]) {
    const url=externalUrl(id,'metadata')
    const detail=await read<any>(url+'&schema=3')
    if (url !== externalUrl(id,'metadata')) throw Error(catalogText.value.artworkChanged)
    refDetails[id]=detail
  }
  return refDetails[id]
}
export const sourceCode:Record<string,string>={official:'Official',others:'Others',own:'Synthetic',corrected:'Corrected'}
export const statusCode:Record<string,string>={pending:'Pending Review',approved:'Approved',fix:'Needs Correction',rejected:'Rejected'}
export const appearanceMap:Record<string,string>={hair:'hair',eyes:'eyes',face:'face',body:'body',outfit:'outfit',items:'items',mood:'mood',core:'fixed',variable:'editable',pending:'unknown'}
export const names = reactive<string[]>([])
export { fileBytes } from '../shared/api'
export function toGraph(doc:any):JobGraph {
  const nodes:JobNode[]=[],links:JobGraph['links']=[]
  if (!doc) return {nodes,links}
  const pin=(name:string):PinType=>/model/i.test(name)?'MODEL':/clip/i.test(name)?'CLIP':/latent|samples/i.test(name)?'LATENT':/cond|positive|negative/i.test(name)?'CONDITIONING':/vae/i.test(name)?'VAE':/image|pixel/i.test(name)?'IMAGE':'TAGS'
  if(Array.isArray(doc.nodes)) {
    for(const n of doc.nodes) nodes.push({id:String(n.id),title:n.type,kind:'loader',inputs:(n.inputs||[]).map((p:any)=>({name:p.name,type:pin(p.name)})),outputs:(n.outputs||[]).map((p:any)=>({name:p.name,type:pin(p.name)})),widgets:(Array.isArray(n.widgets_values)?n.widgets_values:[]).map((v:any,i:number)=>[String(i+1),String(v)]),state:'pending',value:0,max:1,time:0})
    for(const l of doc.links||[]) if(Array.isArray(l))links.push({from:String(l[1]),out:l[2],to:String(l[3]),in:l[4],type:pin(String(l[5]))})
  } else {
    for(const [id,n] of Object.entries<any>(doc)) nodes.push({id,title:n.class_type,kind:/sampler/i.test(n.class_type)?'sampling':'loader',inputs:[],outputs:[],widgets:[],state:'pending',value:0,max:1,time:0})
    const byId=new Map(nodes.map(n=>[n.id,n]))
    for(const n of nodes)for(const [field,v] of Object.entries<any>(doc[n.id].inputs||{})) {
      const src=Array.isArray(v)&&v.length===2?byId.get(String(v[0])):undefined
      if(src && Number.isInteger(v[1]) && v[1]>=0 && v[1]<1024) {
        const type=pin(field);while(src.outputs.length<=v[1])src.outputs.push({name:String(src.outputs.length),type})
        links.push({from:src.id,out:v[1],to:n.id,in:n.inputs.length,type});n.inputs.push({name:field,type})
      } else n.widgets.push([field,typeof v==='string'?v:JSON.stringify(v)])
    }
  }
  return {nodes,links}
}
