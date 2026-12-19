#!/usr/bin/env node
/**
 * 校验 docs/agents/config-balance.md 中的「当前评审总表」与 src/lib/balance.ts 的 FIELD_BALANCE 完全一致。
 * 用法：
 *   node --experimental-strip-types scripts/balance-check.mjs            # 校验
 *   node --experimental-strip-types scripts/balance-check.mjs --print    # 打印表体（用于更新文档）
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FIELD_BALANCE, balanceVerdictOf } from '../src/lib/balance.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const CAT_LABEL = { world: '世界', visual: '视觉', control: '控制', interface: '界面' }

function tableRow(key) {
  const entry = FIELD_BALANCE[key]
  const a = entry.angles
  const v = balanceVerdictOf(key)
  return `| \`${key}\` | ${CAT_LABEL[entry.category]} | ${a.structure} | ${a.rules} | ${a.information} | ${a.mobility} | ${a.risk} | ${a.ergonomics} | ${v.score} | ${v.ranked ? '计入' : '不计'} | ${entry.rationale} |`
}

const keys = Object.keys(FIELD_BALANCE)

if (process.argv.includes('--print')) {
  for (const key of keys) console.log(tableRow(key))
  process.exit(0)
}

const docPath = resolve(ROOT, 'docs/agents/config-balance.md')
const doc = readFileSync(docPath, 'utf8')
// 只解析 §5「当前评审总表」，避免把 §6 判例表误当字段行
const startIdx = doc.indexOf('## 5.')
const endIdx = doc.indexOf('## 6.')
const section = startIdx >= 0 && endIdx > startIdx ? doc.slice(startIdx, endIdx) : doc
const lines = section.split(/\r?\n/)
const docRows = new Map()
for (const line of lines) {
  const m = /^\|\s*`([a-zA-Z][a-zA-Z0-9]*)`\s*\|/.exec(line)
  if (m) docRows.set(m[1], line)
}

const problems = []
for (const key of keys) {
  const expected = tableRow(key)
  const actual = docRows.get(key)
  if (!actual) problems.push(`文档缺少字段行：${key}`)
  else if (actual.trim() !== expected) {
    problems.push(`字段行不一致：${key}\n  期望: ${expected}\n  文档: ${actual}`)
  }
}
for (const key of docRows.keys()) {
  if (!keys.includes(key)) problems.push(`文档含有代码中不存在的字段：${key}`)
}

if (problems.length > 0) {
  console.error(`balance 文档校验失败（${problems.length} 处）：`)
  for (const p of problems.slice(0, 20)) console.error(' - ' + p)
  process.exit(1)
}
console.log(`balance-check OK：${keys.length} 个字段与文档总表一致（计入指纹 ${keys.filter((k) => balanceVerdictOf(k).ranked).length} 项，不计 ${keys.filter((k) => !balanceVerdictOf(k).ranked).length} 项）`)
