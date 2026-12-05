import { MAX_ALIASES, MAX_DESCRIPTION_CHARS, MAX_LINE_CHARS, MAX_OPS_PER_CALL } from './limits.js'

/** 记忆路径只能是 /profile、/preferences 或 /topics|/areas|/people/<名>；<名> 不含空格与斜杠。 */
const FIXED_PATHS = new Set(['/profile', '/preferences'])
const NAMED_PATH = /^\/(?:topics|areas|people)\/(.+)$/
const PATH_NAME = /^[\p{L}\p{N}_-]{1,40}$/u

export const isValidMemoryPath = (path: string): boolean => {
  if (FIXED_PATHS.has(path)) {
    return true
  }
  const name = NAMED_PATH.exec(path)?.[1]
  return name !== undefined && PATH_NAME.test(name)
}

/**
 * 写入前统一清洗文本：去掉控制字符与 <memory> 标签、把空白折叠成单个空格、trim 并截断，
 * 保证注入 system 时不会换行或提前闭合标签。结果为空串表示这条内容不可用。
 */
export const sanitizeText = (text: string, maxChars: number): string =>
  text
    // 先剥标签再折叠空白：标签内允许换行与空格，否则 `</memory\n>` 会漏过。
    .replace(/<\s*\/?\s*memory\s*>/gi, '')
    .replace(/[\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxChars)
    .trim()

/**
 * 本地兜底过滤：证件号、银行卡号、密钥、邮箱、手机号。命中即丢弃整个操作，
 * 只在工具结果里说明原因，不回显原文。这不能替代提示词里的规则。
 */
const BLOCKED_PATTERNS = [
  /\d{17}[\dXx]/,
  /\d{13,19}/,
  /(?:sk-|AKIA)[A-Za-z0-9_-]{8,}/,
  /[\w.+-]+@[\w-]+\.[\w.-]+/,
  /1[3-9]\d{9}/,
]

const hitsBlocklist = (text: string) => BLOCKED_PATTERNS.some((pattern) => pattern.test(text))

export type MemoryOp = {
  op: 'add' | 'replace' | 'remove'
  path: string
  /** replace / remove 必填 */
  id?: string
  /** add / replace 必填 */
  text?: string
  sensitive?: boolean
  description?: string
  aliases?: string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value !== ''

const parseAliases = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return []
  }
  const aliases: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }
    const alias = sanitizeText(item, MAX_DESCRIPTION_CHARS)
    if (alias && !aliases.includes(alias)) {
      aliases.push(alias)
    }
    if (aliases.length === MAX_ALIASES) {
      break
    }
  }
  return aliases
}

/**
 * 校验 memory_update 的入参：只接受 { ops: [...] }，逐个严格校验字段类型，
 * 非法、超限、敏感开关关闭或命中本地过滤的操作丢弃并记下原因（不含原文）。
 */
export const parseUpdateInput = (
  input: unknown,
  opts: { sensitive: boolean }
): { ops: MemoryOp[]; skipped: string[] } => {
  const ops: MemoryOp[] = []
  const skipped: string[] = []
  if (!isRecord(input) || !Array.isArray(input.ops)) {
    return { ops, skipped }
  }
  input.ops.forEach((raw, index) => {
    if (index >= MAX_OPS_PER_CALL) {
      skipped.push('超过单次操作上限')
      return
    }
    if (!isRecord(raw)) {
      skipped.push('操作格式无效')
      return
    }
    const { op, path, id } = raw
    if (op !== 'add' && op !== 'replace' && op !== 'remove') {
      skipped.push('未知操作')
      return
    }
    if (typeof path !== 'string' || !isValidMemoryPath(path)) {
      skipped.push('路径无效')
      return
    }
    if (op === 'remove') {
      if (!isNonEmptyString(id)) {
        skipped.push('缺少 id')
        return
      }
      ops.push({ op, path, id })
      return
    }
    if (op === 'replace' && !isNonEmptyString(id)) {
      skipped.push('缺少 id')
      return
    }
    if (typeof raw.text !== 'string') {
      skipped.push('缺少内容')
      return
    }
    const text = sanitizeText(raw.text, MAX_LINE_CHARS)
    if (!text) {
      skipped.push('内容为空')
      return
    }
    const sensitive = raw.sensitive === true
    if (sensitive && !opts.sensitive) {
      skipped.push('敏感内容已关闭')
      return
    }
    const description =
      typeof raw.description === 'string'
        ? sanitizeText(raw.description, MAX_DESCRIPTION_CHARS)
        : ''
    const aliases = parseAliases(raw.aliases)
    if ([text, description, ...aliases].some(hitsBlocklist)) {
      skipped.push('命中本地过滤')
      return
    }
    ops.push({
      op,
      path,
      text,
      ...(isNonEmptyString(id) ? { id } : {}),
      // 显式传入的 false 也要保留：replace 靠它把误标的条目改回非敏感。
      ...(typeof raw.sensitive === 'boolean' ? { sensitive } : {}),
      ...(description ? { description } : {}),
      ...(aliases.length > 0 ? { aliases } : {}),
    })
  })
  return { ops, skipped }
}
