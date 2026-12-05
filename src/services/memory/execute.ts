import * as db from '../chat/db.js'
import { useSettings } from '../settings.js'
import { MAX_DESCRIPTION_CHARS, MAX_LINE_CHARS, MAX_READ_PATHS } from './limits.js'
import { isValidMemoryPath, parseUpdateInput, sanitizeText } from './ops.js'
import { afterMemoryWrite, getMemoryFiles } from './store.js'
import type { MemoryFile } from './types.js'

/** 工具结果：is_error 为 true 时模型据此自行纠正，循环继续。 */
export type ClientToolResult = { content: string; is_error?: boolean }

type ToolCall = { name: string; input: unknown; invalid?: boolean }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * memory_read 的结果文本：逐个路径输出文件说明与「id 正文」，用空行隔开；
 * 路径非法、不存在分别给出说明，敏感条目按开关过滤，超出上限的路径忽略并在结尾说明。
 */
export const renderReadResult = (
  input: unknown,
  files: MemoryFile[],
  opts: { sensitive: boolean }
): ClientToolResult => {
  if (
    !isRecord(input) ||
    !Array.isArray(input.paths) ||
    !input.paths.every((path) => typeof path === 'string')
  ) {
    return { content: '参数不合法：paths 必须是字符串数组', is_error: true }
  }
  const paths = input.paths as string[]
  const sections = paths.slice(0, MAX_READ_PATHS).map((path) => {
    if (!isValidMemoryPath(path)) {
      return `[${path}] 路径无效`
    }
    const file = files.find((item) => item.path === path)
    if (!file) {
      return `[${path}] 不存在`
    }
    const description = sanitizeText(file.description, MAX_DESCRIPTION_CHARS) || path
    const lines = file.lines
      .filter((line) => opts.sensitive || !line.sensitive)
      .map((line) => `${line.id} ${sanitizeText(line.text, MAX_LINE_CHARS)}`)
    return [`[${path}] ${description}`, ...lines].join('\n')
  })
  if (paths.length > MAX_READ_PATHS) {
    sections.push(`已忽略超出上限的 ${paths.length - MAX_READ_PATHS} 个路径`)
  }
  return { content: sections.join('\n\n') }
}

const summarize = (applied: number, skipped: string[]) =>
  skipped.length === 0
    ? `已应用 ${applied} 个操作`
    : `已应用 ${applied} 个操作；跳过 ${skipped.length} 个：${skipped.join('、')}`

const runUpdate = async (
  input: unknown,
  opts: { sensitive: boolean }
): Promise<ClientToolResult> => {
  if (!isRecord(input) || !Array.isArray(input.ops)) {
    return { content: '参数不合法：ops 必须是数组', is_error: true }
  }
  const { ops, skipped } = parseUpdateInput(input, opts)
  if (ops.length === 0) {
    return { content: summarize(0, skipped), is_error: true }
  }
  try {
    const result = await db.applyMemoryOps(ops)
    await afterMemoryWrite()
    return { content: summarize(result.applied, [...skipped, ...result.skipped]) }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[memory] 写入记忆失败', error)
    return { content: '写入记忆失败，本次操作已回滚', is_error: true }
  }
}

/**
 * 执行一次客户端工具调用。永不抛出：任何异常都转成 is_error 结果，保证工具循环能继续。
 * 同一轮内的多个调用由调用方按顺序串行执行。
 */
export const executeClientTool = async (call: ToolCall): Promise<ClientToolResult> => {
  try {
    if (call.invalid) {
      return { content: '参数不是合法的 JSON', is_error: true }
    }
    const opts = { sensitive: useSettings.getState().memorySensitive }
    switch (call.name) {
      case 'memory_read':
        return renderReadResult(call.input, getMemoryFiles(), opts)
      case 'memory_update':
        return await runUpdate(call.input, opts)
      default:
        return { content: '未知工具', is_error: true }
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[memory] 工具执行失败', error)
    return { content: '工具执行失败', is_error: true }
  }
}
