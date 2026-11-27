import { describe, expect, it, jest } from '@jest/globals'

import { DEFAULT_BID_STYLE_CONFIG } from '../bid.constants'
import { BidInlineEditAgent } from './orchestrator/bid-inline-edit.agent'
import { BidOutlineAgent } from './orchestrator/bid-outline.agent'
import { BidWriterAgent } from './orchestrator/bid-writer.agent'
import { buildWritingPromptFragments } from './prompts/bid-prompt-fragments'
import { ChapterIdeaSkill } from './skills/chapter-idea.skill'
import { ChapterWriteSkill } from './skills/chapter-write.skill'
import { allocatePagesByCategory, OutlinePlanSkill } from './skills/outline-plan.skill'
import { computeLeafSubchapterPlan, OutlineRefineSkill } from './skills/outline-refine.skill'
import { SelectionEditSkill } from './skills/selection-edit.skill'

describe('Bid Agent + Skill 编排引擎', () => {
  it('allocatePagesByCategory 严格保证各级章页数之和等于 targetPages，且工程类 B 类施工方案占比最高', () => {
    const allocated = allocatePagesByCategory(
      [
        { title: '工程概况', category: 'A_OVERVIEW', scoringPointRefs: [] },
        { title: '主要施工技术方案', category: 'B_TECH_PLAN', scoringPointRefs: ['sc-1'] },
        { title: '重点难点应对', category: 'C_KEY_POINTS', scoringPointRefs: ['sc-1'] },
        { title: '质量安全文明环保', category: 'D_QUALITY_SAFETY', scoringPointRefs: ['sc-2'] },
        { title: '进度与资源投入', category: 'E_SCHEDULE_RESOURCE', scoringPointRefs: ['sc-3'] },
      ],
      100,
    )

    const sum = allocated.reduce((acc, item) => acc + item.targetPages, 0)
    expect(sum).toBe(100)
    const techPlan = allocated.find(c => c.category === 'B_TECH_PLAN')!
    const overview = allocated.find(c => c.category === 'A_OVERVIEW')!
    expect(techPlan.targetPages).toBeGreaterThanOrEqual(40)
    expect(overview.targetPages).toBeLessThanOrEqual(5)
  })

  it('computeLeafSubchapterPlan 按页数与每页字数反推合理子节数，buildWritingPromptFragments 注入暗标与反占位符约束', () => {
    expect(computeLeafSubchapterPlan(12, 500)).toBeGreaterThanOrEqual(3)

    const fragments = buildWritingPromptFragments({
      projectType: 'goods',
      styleConfig: { ...DEFAULT_BID_STYLE_CONFIG, darkBidMode: true, noSubject: true },
      hasDocMaterials: true,
      hasProductMaterials: true,
    })

    expect(fragments.darkBidRules).toContain('暗标')
    expect(fragments.antiAiRules).toContain('[X]')
    expect(fragments.industryGuard).toContain('严禁')
    expect(fragments.ragRules).toContain('产品')
  })

  it('BidOutlineAgent.generateOutline 生成带规范 numbering（1 / 1.1）且总页数守恒的多级目录树', async () => {
    const llmStub = {
      getReasoningModel: () => 'o3-mini',
      getDefaultModel: () => 'gpt-4o-mini',
      generateStructuredJson: jest.fn((opts: { messages: { content: string }[] }) => {
        const text = opts.messages.map(m => m.content).join('\n')
        if (text.includes('outlineChapters')) {
          return Promise.resolve({
            data: {
              outlineChapters: [
                { title: '工程概况', category: 'A_OVERVIEW', scoringPointRefs: [] },
                { title: '主要施工技术方案', category: 'B_TECH_PLAN', scoringPointRefs: ['sc-1'] },
              ],
            },
            usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
            model: 'o3-mini',
          })
        }
        return Promise.resolve({
          data: {
            subChapters: [
              { title: '施工准备', scoringPointRefs: ['sc-1'] },
              { title: '核心工艺', scoringPointRefs: ['sc-1'] },
            ],
          },
          usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
          model: 'gpt-4o-mini',
        })
      }),
    }

    const outlineAgent = new BidOutlineAgent(
      new OutlinePlanSkill(llmStub as never),
      new OutlineRefineSkill(llmStub as never),
    )

    const nodes = await outlineAgent.generateOutline(
      { tenantId: 't-1', projectId: 'p-1', proposalId: 'prop-1' },
      {
        projectTitle: '高标准农田',
        projectType: 'engineering',
        strategy: 'merged',
        targetPages: 50,
        tenderRequirements: '暗标评审',
        bidComposition: '第一章 概况',
        scoringCriteria: [{ id: 'sc-1', category: '施工', item: '方案', maxScore: 20, detail: '细则' }],
      },
    )

    const level1 = nodes.filter(n => n.level === 1)
    expect(level1).toHaveLength(2)
    expect(level1[0].numbering).toBe('1')
    expect(level1[1].numbering).toBe('2')
    expect(level1.reduce((acc, n) => acc + n.targetPages, 0)).toBe(50)
    expect(nodes.some(n => n.level === 2 && n.numbering === '1.1')).toBe(true)
  })

  it('BidWriterAgent.writeChapter 先召回租户 RAG 切片、生成思路再流式回调 onDelta 并输出 Tiptap JSON', async () => {
    const llmStub = {
      getDefaultModel: () => 'gpt-4o-mini',
      chatCompletion: jest.fn(() => Promise.resolve({
        content: '逻辑定位：核心施工工艺。\n核心骨架：\n- 准备\n- 施工',
        model: 'gpt-4o-mini',
        usage: { promptTokens: 20, completionTokens: 20, totalTokens: 40 },
      })),
      streamChatCompletion: jest.fn(async function* () {
        await Promise.resolve()
        yield { delta: '## 施工准备\n\n完成图纸会审与测量放线。', done: false }
        yield { delta: '\n\n- 执行三检制验收闭环', done: false }
        yield { delta: '', done: true }
      }),
    }
    const vectorStub = {
      hybridSearch: jest.fn(() => Promise.resolve([
        {
          chunkId: 'ck-1',
          documentId: 'doc-1',
          kbType: 'tech_doc',
          chunkIndex: 0,
          headingPath: '第一章',
          content: '采用装配式施工工艺，误差控制在 2mm 内。',
          metadata: { title: '企业工法库' },
          score: 0.91,
        },
      ])),
    }

    const deltas: string[] = []
    const writerAgent = new BidWriterAgent(
      new ChapterIdeaSkill(llmStub as never),
      new ChapterWriteSkill(llmStub as never),
      vectorStub as never,
    )

    const res = await writerAgent.writeChapter(
      {
        tenantId: 't-1',
        projectId: 'p-1',
        proposalId: 'prop-1',
        onDelta: (d) => { deltas.push(d) },
      },
      {
        projectTitle: '高标准农田',
        projectType: 'engineering',
        chapterTitle: '施工准备与测量放线',
        chapterNumbering: '1.1',
        targetWords: 1200,
        totalPages: 100,
        styleConfig: DEFAULT_BID_STYLE_CONFIG,
        tenderRequirements: '暗标',
        scoringCriteria: [],
        linkedKbDocIds: ['doc-1'],
        linkedKbProductIds: [],
      },
    )

    expect(deltas.length).toBeGreaterThanOrEqual(2)
    expect(res.ragCitations).toHaveLength(1)
    expect(res.ragCitations[0].title).toBe('企业工法库')
    expect(res.writingIdea).toContain('核心骨架')
    expect(res.contentHtml).toContain('<h2>')
    expect(res.contentJson).toMatchObject({ type: 'doc' })
    expect(res.wordCount).toBeGreaterThan(10)
  })

  it('BidInlineEditAgent.editSelection 按 expand 动作自动计算 150% 目标字数并调用 LlmService', async () => {
    const llmStub = {
      getDefaultModel: () => 'gpt-4o-mini',
      chatCompletion: jest.fn(() => Promise.resolve({
        content: '扩写后的专业技术方案内容，涵盖材料报验、工艺控制与质量验收闭环。',
        model: 'gpt-4o-mini',
        usage: { promptTokens: 15, completionTokens: 25, totalTokens: 40 },
      })),
    }

    const editAgent = new BidInlineEditAgent(new SelectionEditSkill(llmStub as never))
    const res = await editAgent.editSelection(
      { tenantId: 't-1', projectId: 'p-1', proposalId: 'prop-1' },
      { action: 'expand', selectedText: '严格控制混凝土浇筑质量。' },
    )

    expect(res.resultText).toContain('扩写后')
    expect(llmStub.chatCompletion).toHaveBeenCalledWith(expect.objectContaining({
      messages: expect.arrayContaining([
        expect.objectContaining({
          content: expect.stringContaining('150%'),
        }),
      ]),
    }))
  })
})
