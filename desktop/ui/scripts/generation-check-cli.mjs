// 用前端的檢查函式跑一批任務參數，把每一筆的問題清單印成 JSON。
// scripts/test-generation-check.py 用它和後端的實作逐筆比對。
//
// 用法：node scripts/generation-check-cli.mjs <cases.json>
// cases.json 是任務參數的陣列；輸出是同樣長度的陣列，每一項是 [{code, level, params}]。
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../../..')
const source = readFileSync(resolve(here, '../src/shared/generationCheck.ts'), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } })
const { checkGeneration } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'))

const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const capabilities = json(resolve(root, 'configs/generation-capabilities.json'))
const models = json(resolve(root, 'configs/generation-models.json'))
const families = json(resolve(root, 'configs/model-families.json'))
const cases = json(process.argv[2])
process.stdout.write(JSON.stringify(cases.map((item) => checkGeneration(item, capabilities, models, families))))
