/**
 * 数据与隐私告知的唯一文案源（PRD §10）。
 *
 * 规则：
 * - 按身份分支：登录用户说「保存到你的账号」；游客说「只保存在这台设备的本次会话」。
 * - 禁止出现「不会上传」「仅本地」这类与实际行为不符的说法，页面不要再自己写。
 */
export type DataIdentity = "guest" | "user";

export interface DataPrivacyCopy {
  /** 首页首屏。 */
  home: string;
  /** 引导页页脚。 */
  onboarding: string;
  /** 登录/注册表单下。 */
  authForm: string;
  /** 登录页游客入口旁。 */
  authGuestEntry: string;
  /** 任务产出上传处。 */
  attachment: string;
  /** 模型设置页：告诉用户哪些内容会发给所选模型。 */
  modelSettings: string;
  /** 确认目标页页脚。 */
  goalFooter: string;
}

export const dataPrivacyCopy: Record<DataIdentity, DataPrivacyCopy> = {
  guest: {
    home: "游客模式 · 数据只保存在这台设备的本次会话，关闭浏览器后不再保留。登录后可以长期保存。",
    onboarding:
      "你现在是游客模式：回答只保存在这台设备的本次会话，关闭浏览器后需要重新填写，也不能上传附件。登录后可以长期保存并接着上次进度继续。",
    authForm:
      "登录后，你的职业画像、目标岗位、能力结果、成长路线和任务记录会保存在你的账号里，你可以随时导出或删除。",
    authGuestEntry:
      "也可以先以游客身份体验：数据只保存在本次会话，关闭浏览器后不保留，且不能上传附件。",
    attachment: "游客模式不能上传附件。登录后可以上传图片和 Word。",
    modelSettings: "",
    goalFooter:
      "确认后进入 Career OS 首页；游客数据只保存在这台设备的本次会话，登录后才能长期保存。",
  },
  user: {
    home: "已登录 · 你的画像、目标、能力结果、成长路线和任务记录会保存在你的账号里，可随时导出或删除。",
    onboarding:
      "你的回答会保存到你的账号，下次登录可以继续。简历里可以删掉与职业无关的个人敏感信息。",
    authForm:
      "登录后，你的职业画像、目标岗位、能力结果、成长路线和任务记录会保存在你的账号里，你可以随时导出或删除。",
    authGuestEntry: "",
    attachment:
      "附件保存在你的账号里，只有你能查看。系统会把图片里的文字识别出来、把 Word 内容提取出来用于 AI 评审，这段文字会发送给你选择的 AI 模型。",
    modelSettings:
      "你选择的模型会收到：画像回答、简历与 JD 文本、能力证据摘要、任务产出文字（含附件提取的文字）。不会收到：密码、API Key、邮箱、账号 ID。",
    goalFooter:
      "确认后进入 Career OS 首页；你的职业数据会保存到你的账号，可随时导出或删除。",
  },
};

export function getDataPrivacyCopy(mode: DataIdentity): DataPrivacyCopy {
  return dataPrivacyCopy[mode];
}
