/**
 * 可由未来后台或用户级配置覆盖；业务判断只读取传入策略。
 * @type {Readonly<import("../types/growth-roadmap").RoadmapAdjustmentPolicy>}
 */
export const DEFAULT_ROADMAP_ADJUSTMENT_POLICY = Object.freeze({
  windowDays: 30,
  maxAdjustments: 2,
});
