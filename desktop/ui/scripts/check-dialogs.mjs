import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { babelParse, parse, walk } from 'vue/compiler-sfc'

const src = fileURLToPath(new URL('../src/', import.meta.url))
const motion = resolve(src, 'composables/motion')

// Existing panels with their own Vue transitions. Match the panel, not its entire file.
const existingPanels = new Set([
  'components/SettingsPanel.vue:settings__panel',
  'components/generate/GenAiStudio.vue:gdel',
  'components/generate/GenAssistantSetup.vue:gsetup',
  'components/generate/GenCharacterPicker.vue:gchar',
  'components/generate/GenImagePicker.vue:gpick',
  'components/generate/GenLightbox.vue:glight',
  'components/generate/GenTaskDialog.vue:gtask',
  'components/workflows/WflImport.vue:wfli',
])

function* elements(node) {
  for (const child of node?.children ?? []) {
    if (child.type !== 1) continue // Vue template element
    yield child
    yield* elements(child)
  }
}

function attr(el, name) {
  return el.props.find(p => p.name === name)?.value?.content
}

function check(file) {
  const path = relative(src, file).split(sep).join('/')
  const report = (line, message) => {
    console.error(`src/${path}:${line}  ${message}`)
    process.exitCode = 1
  }
  const { descriptor } = parse(readFileSync(file, 'utf8'), { filename: file })
  const tags = [...elements(descriptor.template?.ast)]
  const dialogs = tags.filter(el => el.tag === 'dialog')
  for (const el of tags.filter(el => el.tagType === 0 && el.tag !== 'dialog')) {
    const modal = attr(el, 'role') === 'alertdialog' || attr(el, 'aria-modal') === 'true'
      || el.props.some(p => p.name === 'bind' && p.arg?.content === 'aria-modal' && p.exp?.content !== 'false')
    if (modal && !(attr(el, 'class') ?? '').split(/\s+/).some(c => existingPanels.has(path + ':' + c))) {
      report(el.loc.start.line, '新增彈窗請使用 ConfirmationDialog 或原生 <dialog> 搭配 closeDialog()。')
    }
  }
  if (!dialogs.length) return
  const modalTags = new Set(dialogs.flatMap(el => [el, ...elements(el)]))

  const refs = new Set(dialogs.map(el => attr(el, 'ref')).filter(Boolean))
  const aliases = new Set()
  const helpers = new Set()
  const namespaces = new Set()
  const calls = []
  let usesHelper = false
  function isSharedCall(callee) {
    return helpers.has(callee.name) || (namespaces.has(callee.object?.name) && callee.property?.name === 'closeDialog')
  }
  function isDialog(expr) {
    return expr?.type === 'Identifier' ? aliases.has(expr.name) || refs.has(expr.name)
      : expr?.property?.name === 'value' && refs.has(expr.object?.name)
  }
  function scan(ast, lineOffset) {
    if (!ast) return
    walk(ast, { enter(node) {
      if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && isDialog(node.init)) {
        aliases.add(node.id.name)
      }
      if (node.type === 'CallExpression' || node.type === 'OptionalCallExpression') {
        calls.push({ node, line: lineOffset + node.loc.start.line })
      }
    } })
  }
  for (const block of [descriptor.script, descriptor.scriptSetup].filter(Boolean)) {
    const plugins = []
    if (['ts', 'tsx'].includes(block.lang)) plugins.push('typescript')
    if (['jsx', 'tsx'].includes(block.lang)) plugins.push('jsx')
    const ast = babelParse(block.content, { sourceType: 'module', plugins })
    for (const entry of ast.program.body) {
      if (entry.type !== 'ImportDeclaration' || resolve(dirname(file), entry.source.value.replace(/\.ts$/, '')) !== motion) continue
      for (const spec of entry.specifiers) {
        if (spec.imported?.name === 'closeDialog') helpers.add(spec.local.name)
        if (spec.type === 'ImportNamespaceSpecifier') namespaces.add(spec.local.name)
      }
    }
    scan(ast, block.loc.start.line - 1)
  }
  for (const el of tags) {
    for (const prop of el.props) {
      if (prop.name !== 'on') continue
      const handler = prop.exp?.ast
      scan(handler, prop.loc.start.line - 1)
      if (modalTags.has(el) && el.tagType === 0 && handler?.type === 'CallExpression' && ['emit', '$emit'].includes(handler.callee.name)
        && handler.arguments[0]?.value === 'close') {
        report(prop.loc.start.line, '請在 closeDialog() 的完成回呼中通知父層關閉。')
      }
    }
    if (el.tag === 'dialog' && el.props.some(p => p.name === 'open' || p.name === 'bind' && p.arg?.content === 'open')) {
      report(el.loc.start.line, '請使用 showModal() 開窗，以 closeDialog() 收起。')
    }
    if (el.tag === 'dialog' && !el.props.some(p => p.name === 'on' && p.arg?.content === 'cancel'
      && p.modifiers.some(m => m.content === 'prevent'))) {
      report(el.loc.start.line, '請用 @cancel.prevent 把 Esc 與原生取消事件交給共用退場。')
    }
    if (attr(el, 'method')?.toLowerCase() === 'dialog' || attr(el, 'formmethod')?.toLowerCase() === 'dialog') {
      report(el.loc.start.line, 'method="dialog" 會提前關閉視窗，請改經 closeDialog()。')
    }
  }
  for (const { node, line } of calls) {
    const callee = node.callee
    if (isSharedCall(callee)) usesHelper = true
    if ((callee.property?.name ?? callee.property?.value) === 'close' && isDialog(callee.object)) {
      report(line, '直接呼叫原生 close() 會略過退場，請使用共用 closeDialog()。')
    }
  }
  if (!usesHelper) report(dialogs[0].loc.start.line, '持有 <dialog> 的元件須呼叫 motion.ts 的 closeDialog()。')
}

for (const entry of readdirSync(src, { recursive: true, withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.vue')) check(join(entry.parentPath, entry.name))
}
if (process.exitCode) console.error('詳見 desktop/ui/AGENTS.md 與 wiki/02-interfaces/motion.md。')
else console.log('Desktop dialog checks passed.')
