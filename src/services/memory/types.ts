/** 一条记忆。只保存用户亲口说过的事实。 */
export type MemoryLine = {
  /** 形如 l_ab12cd，文件内唯一；模型按它引用已有条目 */
  id: string
  text: string
  /** 命中敏感类别；"包含敏感话题"关闭时不会新增，已有的也不注入、不返回 */
  sensitive: boolean
  createdAt: number
}

export type MemoryFile = {
  /** 主键，只允许 isValidMemoryPath 认可的路径形式 */
  path: string
  /** 一行描述，用于索引行 */
  description: string
  aliases: string[]
  lines: MemoryLine[]
  /** 每次写入 +1，为跨标签页冲突检测预留 */
  version: number
  updatedAt: number
}
