import { live, act } from './workstation'
import { desk, row } from './production'
/** 角色管理與生成共用的角色狀態。 */
import { reactive } from 'vue'

/** 外觀與設定細節的十個欄位 */
export const APPEARANCE_KEYS = ['hair', 'eyes', 'face', 'body', 'outfit', 'items', 'mood', 'core', 'variable', 'pending'] as const
export type AppearanceKey = (typeof APPEARANCE_KEYS)[number]

export interface CharacterOutfit {
  id: string
  name: string
  prompt: string
}

export type CastOutfits = Record<string, CharacterOutfit | null>

export interface OutfitPresets {
  selected: string
  options: CharacterOutfit[]
}

export function selectedOutfit(presets?: OutfitPresets) {
  return presets?.options.find(option => option.id === presets.selected)
}

export function castOutfit(character: Character, choices?: CastOutfits) {
  return choices && Object.hasOwn(choices, character.id) ? choices[character.id] : selectedOutfit(character.outfitPresets) ?? null
}

export function characterPrompt(character: Character, choices?: CastOutfits) {
  return [character.corePrompt, castOutfit(character, choices)?.prompt.trim()].filter(Boolean).join('\n')
}

export interface CharacterLora {
  enabled?: boolean
  name: string
  strength: number
  clipStrength: number
}

export function characterLoraStack(value?: CharacterLora | CharacterLora[]): CharacterLora[] {
  return Array.isArray(value) ? value : value ? [value] : []
}

export interface Character {
  id: string
  /** 作品名稱 */
  game: string
  name: string
  /** LoRA Trigger Word */
  trigger: string
  /** 使用者自己下的標籤，用來快速找角色 */
  tags: string[]
  /** 角色核心 Prompt 與 Negative Prompt */
  corePrompt: string
  outfitPresets?: OutfitPresets
  negative: string
  appearance: Record<AppearanceKey, string>
  kreaLoras?: CharacterLora[]
  bodyPromptPosition?: 'front'
  /** 資料來源與授權 */
  source: string
  /** 立繪示意圖的色相與變化種子（搭配 components/refs/art.ts 的 artwork） */
  hue: number
  art: number
  /** 立繪圖片的寬高比；知道比例才能把選定的位置擺到畫面中央 */
  portraitRatio?: number
  /** 立繪要保留在畫面中央的位置（0–1，相對於整張圖） */
  portraitFocus?: PortraitFocus
  favorite: boolean
  updatedAt: number
  /** 作品自己的一格：多人場景的產出歸在這裡，不是角色，不能被選來生成 */
  work?: boolean
  /** 跨作品的「多人構圖」格 */
  mixed?: boolean
}

export interface PortraitFocus {
  x: number
  y: number
}

const blank = (): Record<AppearanceKey, string> => ({ hair: '', eyes: '', face: '', body: '', outfit: '', items: '', mood: '', core: '', variable: '', pending: '' })

function previewCharacters(): Character[] {
  const DAY = 86_400_000
  const now = Date.now()
  return [
    {
      id: 'harune',
      game: '星霜紀行',
      name: '晴音・見習魔導士',
      trigger: 'harune_mage',
      tags: ['主角', '女性', '已有 LoRA'],
      corePrompt: 'harune_mage, 1girl, solo, short black hair, bob cut, leaf hairpin, green eyes, beige cardigan, plaid skirt',
      negative: 'multiple girls, long hair, blonde hair, text, watermark',
      appearance: {
        hair: '黑色鮑伯短髮，瀏海齊眉',
        eyes: '綠色，眼角微微上揚',
        face: '圓臉，鼻尖有淡淡雀斑',
        body: '身形嬌小，約 150 cm',
        outfit: '米色針織外套、深綠格紋短裙',
        items: '右側別一支葉形髮夾（位置不能反）、斜背小書包',
        mood: '好奇心強，說話很快',
        core: '黑色鮑伯短髮、葉形髮夾、綠眼',
        variable: '服裝、表情、場景',
        pending: '冬季服裝的配色還沒有官方設定',
      },
      source: '官方網站角色介紹頁、遊戲內立繪。僅供個人訓練使用。',
      hue: 150,
      art: 412,
      favorite: true,
      updatedAt: now - 2 * DAY,
    },
    {
      id: 'byakuya',
      game: '星霜紀行',
      name: '白夜・旅團斥候',
      trigger: 'byakuya_scout',
      tags: ['男性', '已有 LoRA'],
      corePrompt: 'byakuya_scout, 1boy, solo, short silver hair, dark navy cloak, leather armor, sharp eyes',
      negative: 'long hair, bright colors, smile, text, watermark',
      appearance: {
        hair: '銀色短髮，瀏海蓋住右眉',
        eyes: '灰藍色，眼神銳利',
        face: '輪廓分明，下巴有一道舊疤',
        body: '高瘦，約 178 cm',
        outfit: '深藍色連帽披風、皮革輕甲',
        items: '腰間短劍、旅團徽章',
        mood: '沉默寡言，很少笑',
        core: '銀髮、深藍披風、下巴的疤',
        variable: '披風是否戴帽、武器',
        pending: '',
      },
      source: '官方設定集掃描。僅供個人訓練使用。',
      hue: 222,
      art: 187,
      favorite: false,
      updatedAt: now - 9 * DAY,
    },
    {
      id: 'geo-robot',
      game: '幾何小鎮',
      name: '幾何機器人',
      trigger: 'geo_robot',
      tags: ['吉祥物', '機械', '已有 LoRA'],
      corePrompt: 'geo_robot, robot, no humans, cube head, yellow round eyes, white body, small antenna',
      negative: 'human, girl, boy, realistic face, text, watermark',
      appearance: {
        hair: '',
        eyes: '兩顆黃色圓形燈',
        face: '立方體的頭，沒有嘴',
        body: '白色圓筒身體，短手短腳',
        outfit: '',
        items: '頭頂一根小天線',
        mood: '呆萌',
        core: '立方頭、黃色圓眼、天線',
        variable: '姿勢、場景',
        pending: '',
      },
      source: '官方周邊商品圖。僅供個人訓練使用。',
      hue: 96,
      art: 733,
      favorite: false,
      updatedAt: now - 20 * DAY,
    },
    {
      id: 'mirei',
      game: '星霜紀行',
      name: '澪・觀星術士',
      trigger: 'mirei_stargazer',
      tags: ['女性', '待訓練'],
      corePrompt: 'mirei_stargazer, 1girl, solo, long dark blue hair, star hairpin, purple eyes, robe',
      negative: 'short hair, text, watermark',
      appearance: { ...blank(), hair: '深藍色長直髮', eyes: '紫色', outfit: '觀星術士的長袍', core: '星形髮夾、紫眼' },
      source: '官方網站角色介紹頁。',
      hue: 256,
      art: 58,
      favorite: false,
      updatedAt: now - 4 * DAY,
    },
    {
      id: 'kagari',
      game: '星霜紀行',
      name: '篝・炎之劍士',
      trigger: 'kagari_blade',
      tags: ['女性', '待訓練'],
      corePrompt: 'kagari_blade, 1girl, solo, red ponytail, golden eyes, katana, haori',
      negative: 'long loose hair, text, watermark',
      appearance: { ...blank(), hair: '紅色高馬尾', eyes: '金色', outfit: '羽織、護手', items: '一把打刀', core: '紅馬尾、金眼、打刀' },
      source: '官方網站角色介紹頁。',
      hue: 12,
      art: 291,
      favorite: true,
      updatedAt: now - 6 * DAY,
    },
    {
      id: 'toru',
      game: '幾何小鎮',
      name: '圓錐郵差',
      trigger: 'cone_postman',
      tags: ['吉祥物', '機械', '待訓練'],
      corePrompt: 'cone_postman, robot, no humans, cone head, blue cap, mail bag',
      negative: 'human, text, watermark',
      appearance: { ...blank(), face: '圓錐形的頭', outfit: '藍色郵差帽', items: '斜背的郵件包', core: '圓錐頭、郵差帽' },
      source: '官方周邊商品圖。',
      hue: 204,
      art: 640,
      favorite: false,
      updatedAt: now - 30 * DAY,
    },
    {
      id: 'luna',
      game: '月下茶會',
      name: '露娜・茶館店長',
      trigger: 'luna_teahouse',
      tags: ['女性', '原創'],
      corePrompt: 'luna_teahouse, 1girl, solo, short lavender hair, cat ears, apron, green eyes',
      negative: 'long hair, text, watermark',
      appearance: { ...blank(), hair: '薰衣草色短髮', eyes: '綠色', outfit: '和風圍裙', items: '貓耳', core: '貓耳、薰衣草色短髮' },
      source: '自己的原創角色。',
      hue: 286,
      art: 905,
      favorite: false,
      updatedAt: now - 1 * DAY,
    },
    {
      id: 'sora',
      game: '月下茶會',
      name: '空・常客畫家',
      trigger: 'sora_painter',
      tags: ['男性', '原創'],
      corePrompt: 'sora_painter, 1boy, solo, messy brown hair, round glasses, paint-stained coat',
      negative: 'text, watermark',
      appearance: { ...blank(), hair: '棕色亂髮', eyes: '褐色', outfit: '沾了顏料的外套', items: '圓框眼鏡、速寫本', core: '圓框眼鏡、沾顏料的外套' },
      source: '自己的原創角色。',
      hue: 34,
      art: 126,
      favorite: false,
      updatedAt: now - 12 * DAY,
    },
    {
      id: 'shion',
      game: '星霜紀行',
      name: '紫苑・旅團團長',
      trigger: 'shion_captain',
      tags: ['女性', '反派', '待訓練'],
      corePrompt: 'shion_captain, 1girl, solo, long black hair, hime cut, red eyes, military coat, eyepatch',
      negative: 'short hair, smile, text, watermark',
      appearance: { ...blank(), hair: '黑色姬髮式長髮', eyes: '紅色，右眼戴眼罩', outfit: '披在肩上的軍裝大衣', items: '眼罩、旅團團長的肩章', mood: '冷靜，壓迫感強', core: '眼罩、黑長髮、紅眼', pending: '眼罩的花紋有兩種版本' },
      source: '官方設定集掃描。僅供個人訓練使用。',
      hue: 348,
      art: 517,
      favorite: false,
      updatedAt: now - 3 * DAY,
    },
    {
      id: 'prism',
      game: '幾何小鎮',
      name: '稜鏡鎮長',
      trigger: 'prism_mayor',
      tags: ['吉祥物', '機械'],
      corePrompt: 'prism_mayor, robot, no humans, triangular prism head, top hat, monocle, sash',
      negative: 'human, text, watermark',
      appearance: { ...blank(), face: '三角稜鏡形的頭，會折射出彩虹', outfit: '高禮帽、鎮長綬帶', items: '單片眼鏡', mood: '愛擺架子但很親切', core: '稜鏡頭、高禮帽、綬帶' },
      source: '官方周邊商品圖。',
      hue: 168,
      art: 82,
      favorite: false,
      updatedAt: now - 40 * DAY,
    },
    {
      id: 'noir',
      game: '霧都夜行',
      name: '諾瓦・霧都偵探',
      trigger: 'noir_detective',
      tags: ['男性', '主角', '待訓練'],
      corePrompt: 'noir_detective, 1boy, solo, black slicked hair, trench coat, fedora, amber eyes, stubble',
      negative: 'bright colors, smile, text, watermark',
      appearance: { ...blank(), hair: '往後梳的黑髮', eyes: '琥珀色', face: '有鬍渣', outfit: '風衣、軟呢帽', items: '懷錶', mood: '疲憊、寡言', core: '風衣、軟呢帽、琥珀色眼睛', variable: '是否戴帽、領帶顏色' },
      source: '官方網站角色介紹頁。',
      hue: 44,
      art: 366,
      favorite: false,
      updatedAt: now - 5 * DAY,
    },
    {
      id: 'veil',
      game: '霧都夜行',
      name: '薇兒・夜霧歌姬',
      trigger: 'veil_songstress',
      tags: ['女性', '反派'],
      corePrompt: 'veil_songstress, 1girl, solo, wavy teal hair, veil, violet eyes, evening gown, long gloves',
      negative: 'short hair, casual clothes, text, watermark',
      appearance: { ...blank(), hair: '藍綠色波浪長髮', eyes: '紫羅蘭色', outfit: '晚禮服、長手套', items: '半透明的面紗', mood: '神祕、帶著笑意', core: '面紗、藍綠色波浪髮' },
      source: '官方網站角色介紹頁。',
      hue: 186,
      art: 954,
      favorite: false,
      updatedAt: now - 8 * DAY,
    },
    // 作品格：同作品多人場景的產出歸在這裡
    {
      id: 'work-starfrost',
      game: '星霜紀行',
      name: '星霜紀行',
      trigger: 'work_starfrost',
      tags: [],
      corePrompt: '',
      negative: '',
      appearance: blank(),
      source: '',
      hue: 220,
      art: 377,
      favorite: false,
      updatedAt: now - DAY,
      work: true,
    },
    // 多人構圖：不同作品的角色同框的產出
    {
      id: 'work-mixed',
      game: '多人構圖',
      name: '多人構圖',
      trigger: 'group_demo',
      tags: [],
      corePrompt: '',
      negative: '',
      appearance: blank(),
      source: '',
      hue: 280,
      art: 518,
      favorite: false,
      updatedAt: now - DAY,
      work: true,
      mixed: true,
    },
  ]
}

const state = reactive({ characters: live ? [] : previewCharacters() })

export function useCharactersStore() {
  return {
    state,
    find: (id: string) => state.characters.find((c) => c.id === id) ?? null,
    /** 新增一個空白角色，回傳它 */
    create(): Character {
      const character: Character = {
        id: `new-${Date.now().toString(36)}`,
        game: '',
        name: '',
        trigger: '',
        tags: [],
        corePrompt: '',
        negative: '',
        appearance: blank(),
        source: '',
        hue: Math.floor(Math.random() * 360),
        art: Math.floor(Math.random() * 1000),
        favorite: false,
        updatedAt: Date.now(),
      }
      state.characters.push(character)
      return character
    },
    async remove(id: string) {
      if (live && row(id)) {
        const { flushStudioChanges } = await import('./catalog')
        const { useGenerateStore } = await import('./generateStore')
        await flushStudioChanges()
        const result = await desk('removeCharacter', { id })
        const g = useGenerateStore().state
        for (const session of [g.draft, ...g.sessions]) {
          const updated = result.sessions?.[session.id]
          if (updated) Object.assign(session, updated)
        }
      }
      state.characters = state.characters.filter((c) => c.id !== id)
    },
    async toggleFavorite(character: Character) {
      if(live && row(character.id))await act('character',{id:character.id,favorite:!character.favorite,expectedFields:{favorite:row(character.id)!.data.favorite??null}})
      character.favorite = !character.favorite
    },
  }
}
