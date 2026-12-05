/** 声明给模型的客户端工具；input_schema 与 Anthropic 兼容接口一致。 */
export const MEMORY_TOOLS = [
  {
    name: 'memory_read',
    description:
      '读取记忆文件的完整内容（含每条的 id）。一次可读多个。/profile 和 /preferences 已在上下文中，无需读取；但要 replace 或 remove 条目时仍需先读取以取得 id。',
    input_schema: {
      type: 'object',
      properties: {
        paths: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 5,
          description: '记忆文件路径，如 /areas/chat-demo',
        },
      },
      required: ['paths'],
    },
  },
  {
    name: 'memory_update',
    description:
      '新增、替换或删除记忆条目。add 到不存在的文件时需带 description 并可带 aliases。只记用户亲口说的稳定信息。',
    input_schema: {
      type: 'object',
      properties: {
        ops: {
          type: 'array',
          maxItems: 5,
          items: {
            type: 'object',
            properties: {
              op: { type: 'string', enum: ['add', 'replace', 'remove'] },
              path: { type: 'string' },
              id: { type: 'string', description: 'replace / remove 必填，取自 memory_read 的结果' },
              text: { type: 'string', description: 'add / replace 必填' },
              sensitive: { type: 'boolean' },
              description: { type: 'string' },
              aliases: { type: 'array', items: { type: 'string' } },
            },
            required: ['op', 'path'],
          },
        },
      },
      required: ['ops'],
    },
  },
] as const
