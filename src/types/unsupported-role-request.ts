/**
 * 用户希望后续开放的目标岗位。
 * 这是“探索态”数据：不写入 selectedCareerGoal，也不触发能力校准、Gap、路线和任务。
 */
export interface UnsupportedRoleRequest {
  requestId: string;
  profileId: string;
  roleName: string;
  note: string | null;
  createdAt: string;
}
