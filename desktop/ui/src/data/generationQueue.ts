import { blocking } from '../shared/generationCapabilities'
import { issueText } from '../i18n/sections/generationIssues'
import { flowModes } from './catalog'
import { StudioRequestError } from './workstation'
import { desk, row, owner, photo, fail } from './production'
import { nextTick } from 'vue'
import { text as extraText } from '../i18n/sections/generateExtra'
import { flushStudioChanges } from './studioChanges'
import {
  backendModel, nextUid, type PendingRound, type Round, type Session, nextItemId, versionOf, submitting,
} from './generationState'
import {
  modelDefOf, sameLora, proposalFile, castOf, syncCharacterLora, usesNegative, generationSlots, checkpointParams,
  seedOf, recipeIssues, refinementOf,
} from './generationRecipe'

/**
 * 產出歸屬：單人歸該角色；多人場景沒有主角，同一部作品的角色一起出場時歸到該作品的一格，
 * 跨作品則歸到共用的「多人構圖」一格。
 */
async function outputOwner(cast: string[]): Promise<string | null> {
  if (cast.length <= 1) return cast[0] ?? null
  const games = new Set(cast.map(id => String(row(id)?.data.game ?? '').trim()))
  const [game] = games
  return games.size === 1 && game ? await desk('workRecord', { game }) : await desk('workRecord', { mixed: true })
}

export async function finishSubmission(w: Session, pending: PendingRound) {
 let ids: string[]
 try {
   ids = await desk('queueRound', {session:w.id, submissionId:pending.token, character:pending.character, items:pending.items})
 } catch (error) {
   if (error instanceof StudioRequestError && error.status===400 && w.pendingRound?.token===pending.token) delete w.pendingRound
   throw error
 }
 if (ids.length && !w.rounds.some(round => round.id === pending.round.id)) {
   const round = pending.round
   round.images = ids.map((id,i) => ({id,jobId:id,hue:0,art:0,seed:row(id)?.data.seed ?? pending.items[i].seed,ratio:round.width/round.height,progress:0,done:false,verdict:null,kept:false}))
   w.rounds.push(round)
   w.items.push({id:nextItemId(),kind:'round',round:round.id})
 }
 if (w.pendingRound?.token === pending.token) delete w.pendingRound
 w.updatedAt=Date.now()
}

export async function queueImages(w:Session,count:number,source:'ai'|'manual',r=w.recipe,version=w.current,review=''){
 const plan = versionOf(w, version)?.plan
 if (source !== 'ai' || !plan) syncCharacterLora(r)
 const flow=r.workflowId ? Object.values(flowModes).find(f=>f.id===r.workflowId) : flowModes[r.workflow]
 if (r.workflowId && !flow && !(source==='ai' && plan)) throw Error(extraText.value.store.workflowRemoved)
 const s=r.settings[r.model],cast=castOf(r)
 if (cast.some(id => !row(id))) throw Error(extraText.value.store.characterRemoved)
 let char=await outputOwner(cast)
 if(!r.positive.trim())throw Error(extraText.value.store.positiveRequired)
 if(!Number.isInteger(count)||count<1||count>128)throw Error(extraText.value.store.roundLimit)
 const baseModel=backendModel[r.model]
 const base:any={baseModel,mode:s.mode,width:s.width,height:s.height,steps:s.steps,cfg:s.cfg,sampler:s.sampler,scheduler:s.scheduler,negative:usesNegative(r)?r.negative:'',denoise:s.denoise,guidance:s.guidance,reference_strength:s.referenceStrength,workflowId:flow?.id,workflowLabel:r.workflow,batch:1}
 if(source==='ai' && plan){
   if (plan.graph?.error || (plan.workflowId && !plan.graph?.sha256)) throw Error(extraText.value.store.planWorkflowUnknown)
   base.workflowId=plan.workflowId;base.planWorkflowHash=plan.graph?.sha256;base.frozenPlan=true
 }
 if(r.model==='krea'&&s.stage2)base.refinement=refinementOf(s)
 if(r.model==='checkpoint')Object.assign(base,checkpointParams(r))
 base.loras=s.loras.map(l=>({name:proposalFile(l),enabled:l.on,strength:l.weight,clipStrength:l.clip,...(l.extendWorkflow || l.fromCharacter ? {extendWorkflow: true} : {})}))
 for (const omitted of s.omittedDefaults ?? []) {
   if (cast.includes(omitted.character) && !s.loras.some(l => sameLora(l.name, omitted.name)))
     base.loras.push({name:omitted.name, enabled:false})
 }
 // 上傳圖片、排入之前先檢查：缺必要的圖、模型不支援的生成方式或輸入、超出範圍的數值都在這裡擋下。
 // 後端排程用同一套規則再檢查一次（backend/generation_check.py）。
 const blocked=blocking(recipeIssues(r))
 if(blocked) throw Error(issueText.value(blocked))
 // 來源圖與角色參考圖要掛在一位角色名下；沒有指定角色時用「自由創作」那一格，和這一輪的產出歸屬相同
 if(!char && generationSlots(r).some(key=>(key==='source'||key==='character')&&r.images[key])) char=await desk('generalRecord')
 for(const key of generationSlots(r)){const im=r.images[key];if(!im)continue
 const url=im.url||photo(im.seed)||'',ref=url.includes('/api/artworks/')?new URL(url,location.origin).searchParams.get('name'):null
 // 圖生圖以來源圖的原尺寸編碼：帶上模型的尺寸上限，後端在超過時先縮小一份
 const id=await desk('slot',{slot:key,id:ref?'':url.split('/').pop()?.split('?')[0],ref,name:im.label,character:char,...(key==='source'?{maxSize:modelDefOf(r).maxSize}:{})})
 if(key==='source'||key==='character'){base.reference=id;base.referenceCharacter=owner(id)||char}else base[key]=id
 if(key==='pose')base.poseDenoise=im.strength
 }
 const variants=source==='manual'&&r.variants.length?r.variants.flatMap(v=>Array(Math.max(1,v.count)*r.batch).fill(v.text)):Array(count).fill('')
 const items=variants.map((text,i)=>({...base,prompt:[r.positive,text].filter(Boolean).join(', '),seed:seedOf(r)<0?-1:seedOf(r)+i}))
 const round:Round={id:nextUid(),no:w.rounds.length+1,version,source,model:modelDefOf(r).name,width:s.width,height:s.height,feedback:{open:false,reasons:[],note:'',sent:false},images:[],reviewRequest:review}
 const pending: PendingRound = {token:crypto.randomUUID(), character:char, items, round}
 if(source==='ai') {
   w.pendingRound=pending
   await nextTick()
   await flushStudioChanges()
 }
 await finishSubmission(w,pending)

}

export function recoverSubmission(w: Session) {
  if (!w.pendingRound || submitting.has(w.id)) return
  submitting.add(w.id)
  void finishSubmission(w,w.pendingRound).catch(fail).finally(() => submitting.delete(w.id))
}
