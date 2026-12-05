import { create } from 'zustand'
import * as db from '../chat/db.js'
import type { MemoryFile } from './types.js'

type MemoryState = {
  files: MemoryFile[]
  /** 成功读取过一次；失败不置位，下次调用重试 */
  ready: boolean
}

export const useMemory = create<MemoryState>(() => ({ files: [], ready: false }))

const CHANNEL_NAME = 'chat-demo:memory'

let channel: BroadcastChannel | null = null

/** 重新读取全部记忆文件；读取失败返回 false，调用方按"记忆关闭"处理。 */
export const reloadMemory = async (): Promise<boolean> => {
  try {
    const files = await db.loadMemories()
    useMemory.setState({ files, ready: true })
    return true
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('[memory] 读取记忆失败，本次按记忆关闭处理', error)
    return false
  }
}

let loading: Promise<boolean> | null = null

/** 请求前调用：只加载一次，失败后允许重试；返回记忆是否可用。 */
export const ensureMemoryLoaded = (): Promise<boolean> => {
  if (useMemory.getState().ready) {
    return Promise.resolve(true)
  }
  const pending = (loading ??= reloadMemory().finally(() => {
    loading = null
  }))
  return pending
}

export const getMemoryFiles = () => useMemory.getState().files

/** 本标签页写入或删除成功后刷新，并通知其他标签页。 */
export const afterMemoryWrite = async (): Promise<void> => {
  await reloadMemory()
  channel?.postMessage('changed')
}

// 其他标签页写入后同步刷新；BroadcastChannel 不可用时静默降级为只在打开管理弹窗时刷新。
if (typeof BroadcastChannel === 'function') {
  try {
    channel = new BroadcastChannel(CHANNEL_NAME)
    channel.onmessage = (event: MessageEvent) => {
      if (event.data === 'changed') {
        void reloadMemory()
      }
    }
  } catch {
    channel = null
  }
}
