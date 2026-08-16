import aiProductManagerModel from "./ai-product-manager.json";

/**
 * Career Model Registry 唯一入口。
 * 新增岗位模型时：把 JSON 放进本目录，在这里增加静态 import 并注册到数组。
 * 调用方不得直接引用具体岗位模型文件。
 */
export const rawCareerModels: readonly unknown[] = [aiProductManagerModel];
