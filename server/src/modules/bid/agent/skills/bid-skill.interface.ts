/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: AI 编标可插拔 Skill 统一接口契约（面向纯 NestJS 自建 Agent 编排器）
 */

export interface BidSkillContext {
  tenantId: string
  projectId: string
  proposalId: string
  /** 平台模型分级路由：推理规划走 reasoning，正文与划词走 default */
  modelTier?: 'default' | 'reasoning'
  /** 可选 SSE 流式增量回调 */
  onDelta?: (delta: string) => Promise<void> | void
}

export interface BidAgentSkill<TInput, TOutput> {
  readonly name: string
  readonly description: string
  execute(ctx: BidSkillContext, input: TInput): Promise<TOutput>
}
