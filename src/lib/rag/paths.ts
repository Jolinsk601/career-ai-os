import path from "path";

/**
 * 知识库相关文件的位置。
 *
 * 注意：知识库索引是一个独立的 SQLite 文件，和用户数据库（.data/career-os.sqlite）分开存放：
 * - 用户数据库在 .gitignore 里，Render 上是运行时在持久化磁盘里生成的；
 * - 知识库索引是"静态内容"，所有用户共用，需要跟着代码一起提交、一起部署，
 *   所以放在 data/knowledge/ 下，不进 .data/。
 *
 * 默认路径写成 path.join(process.cwd(), "data", "knowledge", ...) 这种固定子目录的形式，
 * Next.js 构建时只会把 data/knowledge 打包进服务端，而不是把整个项目都打包进去。
 */
export const KNOWLEDGE_CARDS_PATH = process.env.KNOWLEDGE_CARDS_PATH
  ? path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.KNOWLEDGE_CARDS_PATH)
  : path.join(process.cwd(), "data", "knowledge", "ai_pm_knowledge_cards_v1.json");

export const KNOWLEDGE_INDEX_PATH = process.env.KNOWLEDGE_INDEX_PATH
  ? path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.KNOWLEDGE_INDEX_PATH)
  : path.join(process.cwd(), "data", "knowledge", "knowledge-index.sqlite");
