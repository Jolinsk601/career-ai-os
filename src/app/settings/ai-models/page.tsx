import { redirect } from "next/navigation";

/** 旧模型配置入口已下线，设置统一进入账号与数据。 */
export default function AiModelsSettingsPage() {
  redirect("/settings/account");
}
