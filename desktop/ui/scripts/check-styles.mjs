// 檢查延遲載入的功能有沒有用到「樣式定義在別的功能裡」的 class。
//
// 每個功能（src/views/*.vue）是各自延遲載入的區塊，樣式跟著區塊走。元件若用了只定義在另一個功能裡的 class，
// 要等那個功能被開過一次樣式才會出現，直接開這個功能時畫面會壞掉。共用的樣式請放在 src/style.css，
// 或放在 src/shared/*.css 並由用到的元件自己 import。
//
// 判定方式：一個 class 對某個功能「可用」，是指它定義在 style.css、進入點（main.ts）靜態引入的檔案，
// 或這個功能自己靜態引入的檔案裡。樣板用到、但只定義在別處的 class 會被列出來。
// 只出現在狀態修飾（is-*、has-*）的 class 不檢查：它們本來就要搭配主體 class 才有樣式。
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const src = resolve(dirname(fileURLToPath(import.meta.url)), '../src')
const rel = (file) => relative(src, file).replaceAll('\\', '/')

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const file = join(dir, name)
    if (statSync(file).isDirectory()) walk(file, out)
    else if (/\.(vue|css)$/.test(name)) out.push(file)
  }
  return out
}

const cache = new Map()
function parts(file) {
  if (cache.has(file)) return cache.get(file)
  const text = readFileSync(file, 'utf8')
  let result
  if (file.endsWith('.vue')) {
    const script = [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
    const template = text.match(/<template>([\s\S]*)<\/template>/)?.[1] ?? ''
    const style = [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n')
    result = { script, template, style }
  } else if (file.endsWith('.css')) result = { script: '', template: '', style: text }
  else result = { script: text, template: '', style: '' }
  cache.set(file, result)
  return result
}

function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null
  const base = resolve(dirname(from), spec)
  for (const candidate of [base, `${base}.ts`, `${base}.vue`, join(base, 'index.ts')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

/** 靜態引入的閉包；動態 import() 是另一個區塊，不算 */
function closure(entry) {
  const seen = new Set()
  const stack = [entry]
  while (stack.length) {
    const file = stack.pop()
    if (seen.has(file)) continue
    seen.add(file)
    const script = parts(file).script.replace(/import\(\s*['"][^'"]+['"]\s*\)/g, '')
    for (const match of script.matchAll(/import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
      const next = resolveImport(file, match[1])
      if (next && /\.(vue|ts|css)$/.test(next)) stack.push(next)
    }
  }
  return seen
}

function defined(files) {
  const names = new Map()
  for (const file of files) {
    const style = parts(file).style.replace(/\/\*[\s\S]*?\*\//g, '')
    for (const selector of style.matchAll(/([^{}]+)\{/g)) {
      if (selector[1].trim().startsWith('@')) continue
      for (const name of selector[1].matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) {
        if (!names.has(name[1])) names.set(name[1], new Set())
        names.get(name[1]).add(file)
      }
    }
  }
  return names
}

function used(files) {
  const names = new Map()
  const add = (name, file) => {
    if (!/^-?[_a-zA-Z][\w-]*$/.test(name) || /^(is|has)-/.test(name)) return
    if (!names.has(name)) names.set(name, new Set())
    names.get(name).add(file)
  }
  for (const file of files) {
    const { template } = parts(file)
    for (const match of template.matchAll(/(?<![:\w-])class="([^"]*)"/g)) for (const name of match[1].split(/\s+/)) add(name, file)
    for (const match of template.matchAll(/:class="([^"]*)"/g)) {
      for (const quoted of match[1].matchAll(/'([^']+)'/g)) for (const name of quoted[1].split(/\s+/)) add(name, file)
    }
  }
  return names
}

const base = closure(join(src, 'main.ts'))
const baseDefined = defined(base)
const allDefined = defined(walk(src))
const problems = []
const list = (files) => [...files].map(rel).sort().join(', ')

for (const view of readdirSync(join(src, 'views')).filter((name) => name.endsWith('.vue'))) {
  const own = closure(join(src, 'views', view))
  const ownDefined = defined(own)
  const ownOnly = [...own].filter((file) => !base.has(file))
  for (const [name, users] of used(ownOnly)) {
    if (baseDefined.has(name) || ownDefined.has(name) || !allDefined.has(name)) continue
    problems.push(`${view}：.${name} 用在 ${list(users)}，但樣式只定義在 ${list(allDefined.get(name))}`)
  }
}
for (const [name, users] of used(base)) {
  if (baseDefined.has(name) || !allDefined.has(name)) continue
  problems.push(`（隨時載入）：.${name} 用在 ${list(users)}，但樣式只定義在 ${list(allDefined.get(name))}`)
}

if (problems.length) {
  console.error('跨功能的樣式依賴：下列 class 要等別的功能被開過才有樣式。')
  console.error('請把共用樣式搬到 src/style.css，或放進 src/shared/*.css 並由用到的元件 import。\n')
  for (const line of problems.sort()) console.error('  ' + line)
  process.exit(1)
}
console.log('check:styles 通過：各功能用到的樣式都在自己的區塊或共用樣式裡。')
