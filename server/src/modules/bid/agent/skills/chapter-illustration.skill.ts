/*
 * 作者: Antigravity
 * 创建: 2026-11-28
 *
 * 描述: 工程类标书 AI 配图生成 Skill：支持工艺流程/安全文明/平面布置/节点构造 4 类场景，强制暗标无文字水印约束
 */
import { Injectable } from '@nestjs/common'

import type { BidAgentSkill, BidSkillContext } from './bid-skill.interface'
import { ImageGenService } from '../../../infra/ai/image-gen.service'

export type EngineeringIllustrationScene = 'process' | 'safety' | 'layout' | 'structure'

const SCENE_META: Record<EngineeringIllustrationScene, { label: string, promptHint: string }> = {
  process: {
    label: '施工工艺示意图',
    promptHint: 'Clean isometric engineering construction process diagram showing sequential technical steps, crisp architectural line art, white background, no text, no watermark, no company logo.',
  },
  safety: {
    label: '安全文明施工示意图',
    promptHint: 'Standard civil engineering site safety protection and dust-control layout illustration, clean technical schematic style, high contrast, no text, no watermark, no human faces.',
  },
  layout: {
    label: '施工现场平面布置图',
    promptHint: 'Top-down CAD-style civil engineering construction site master layout blueprint showing zones, haul roads, material yard and staging area, crisp vector lines, no text, no watermark.',
  },
  structure: {
    label: '关键节点构造详图',
    promptHint: 'Technical engineering cross-section structural detail drawing with clean hatching and precise geometric layering, blueprint illustration style, no text, no watermark.',
  },
}

export interface ChapterIllustrationInput {
  projectTitle: string
  chapterTitle: string
  scene: EngineeringIllustrationScene
  customPrompt?: string
  darkBidMode?: boolean
}

export interface ChapterIllustrationOutput {
  buffer: Buffer
  mimeType: 'image/png'
  caption: string
  revisedPrompt: string
  model: string
  isMock: boolean
}

@Injectable()
export class ChapterIllustrationSkill implements BidAgentSkill<ChapterIllustrationInput, ChapterIllustrationOutput> {
  readonly name = 'chapter-illustration'
  readonly description = '生成符合暗标规范的工程施工组织设计专业配图（工艺/安全/场布/节点构造）'

  constructor(private readonly imageGenService: ImageGenService) {}

  async execute(ctx: BidSkillContext, input: ChapterIllustrationInput): Promise<ChapterIllustrationOutput> {
    const meta = SCENE_META[input.scene] ?? SCENE_META.process
    const grayscaleHint = input.darkBidMode
      ? 'Monochrome black-and-white grayscale technical blueprint style strictly compliant with blind-bid rules.'
      : 'Professional engineering blue-gray technical illustration palette.'
    const userNote = input.customPrompt?.trim() ? `Focus details: ${input.customPrompt.trim()}.` : ''
    const prompt = [
      `Engineering technical illustration for "${input.chapterTitle}" (${input.projectTitle}).`,
      meta.promptHint,
      grayscaleHint,
      userNote,
      'Strictly forbidden: any company name, logo, watermark, signature, or garbled text.',
    ].filter(Boolean).join(' ')

    const generated = await this.imageGenService.generateImage({
      tenantId: ctx.tenantId,
      prompt,
      grayscale: Boolean(input.darkBidMode),
    })

    return {
      buffer: generated.buffer,
      mimeType: generated.mimeType,
      caption: `${input.chapterTitle} - ${meta.label}`,
      revisedPrompt: generated.revisedPrompt,
      model: generated.model,
      isMock: generated.isMock,
    }
  }
}
