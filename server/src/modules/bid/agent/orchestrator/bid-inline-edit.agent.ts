/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 划词微调 Agent 编排器：封装 selection-edit Skill 支撑 Tiptap 编辑器选中文本实时改写/扩写/缩写/转表格/流程图
 */
import { Injectable } from '@nestjs/common'

import type { BidSkillContext } from '../skills/bid-skill.interface'
import {
  SelectionEditSkill,
  type SelectionEditInput,
  type SelectionEditOutput,
} from '../skills/selection-edit.skill'

@Injectable()
export class BidInlineEditAgent {
  constructor(private readonly selectionEditSkill: SelectionEditSkill) {}

  async editSelection(
    ctx: BidSkillContext,
    input: SelectionEditInput,
  ): Promise<SelectionEditOutput> {
    return this.selectionEditSkill.execute(ctx, input)
  }
}
