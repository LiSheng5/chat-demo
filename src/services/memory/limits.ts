/** 记忆文件总数上限，超出后不再新建文件。 */
export const MAX_FILES = 40
/** 单个文件的条目数上限。 */
export const MAX_LINES_PER_FILE = 40
/** 单条记忆的字符上限。 */
export const MAX_LINE_CHARS = 120
/** 文件描述与别名的字符上限。 */
export const MAX_DESCRIPTION_CHARS = 60
/** 单个文件的别名个数上限。 */
export const MAX_ALIASES = 5
/** 一次 memory_update 最多执行的操作数。 */
export const MAX_OPS_PER_CALL = 5
/** 一次 memory_read 最多读取的路径数。 */
export const MAX_READ_PATHS = 5
/** 注入 system 的 /profile 与 /preferences 正文合计字符上限。 */
export const INJECT_BUDGET = 3000
/** 一次回复里最多执行几轮工具调用。 */
export const MAX_TOOL_ROUNDS = 4
