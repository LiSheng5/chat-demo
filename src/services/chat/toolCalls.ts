import type { MessageStreamEvent } from '../api/types.js'

export type ClientToolCall = { id: string; name: string; input: unknown; invalid?: boolean }

type PendingCall = { id: string; name: string; input: unknown; json: string }

/**
 * 从一轮流式事件里收集客户端工具调用；每轮新建一个实例。
 * 参数既可能在 content_block_start 就完整给出，也可能经 input_json_delta 增量下发，两种都支持；
 * 累积的 JSON 解析失败时标记 invalid，由执行层回一个错误结果让模型自行纠正。
 */
export class ToolCallCollector {
  private readonly pending = new Map<number, PendingCall>()
  private readonly finished: ClientToolCall[] = []

  feed(event: MessageStreamEvent): void {
    if (event.type === 'content_block_start') {
      if (event.content_block.type === 'tool_use') {
        const { id, name, input } = event.content_block
        this.pending.set(event.index, { id, name, input, json: '' })
      }
      return
    }
    if (event.type === 'content_block_delta') {
      if (event.delta.type === 'input_json_delta') {
        const call = this.pending.get(event.index)
        if (call) {
          call.json += event.delta.partial_json
        }
      }
      return
    }
    if (event.type === 'content_block_stop') {
      const call = this.pending.get(event.index)
      if (!call) {
        return
      }
      this.pending.delete(event.index)
      this.finished.push(this.settle(call))
    }
  }

  /** 已完整结束的调用，按出现顺序 */
  get calls(): ClientToolCall[] {
    return this.finished
  }

  private settle(call: PendingCall): ClientToolCall {
    if (call.json === '') {
      return { id: call.id, name: call.name, input: call.input }
    }
    try {
      return { id: call.id, name: call.name, input: JSON.parse(call.json) }
    } catch {
      return { id: call.id, name: call.name, input: {}, invalid: true }
    }
  }
}
