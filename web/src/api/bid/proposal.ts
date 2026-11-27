/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 投标方案多方案管理接口：创建、+ 再写一份克隆、详情查询、配置更新与删除
 */
import { http } from '../http'
import type {
  BidOutlineStrategy,
  BidProposalDetailVO,
  BidProposalStage,
  BidProposalVO,
  BidStyleConfig,
} from './types'

export interface BidProposalCreateData {
  projectId: string
  name: string
  targetPages?: number
  targetWords?: number
  stylePresetId?: string
  styleConfig?: Partial<BidStyleConfig>
  outlineStrategy?: BidOutlineStrategy
  linkedKbDocIds?: string[]
  linkedKbProductIds?: string[]
}

export interface BidProposalUpdateData {
  name?: string
  targetPages?: number
  targetWords?: number
  styleConfig?: Partial<BidStyleConfig>
  outlineStrategy?: BidOutlineStrategy
  linkedKbDocIds?: string[]
  linkedKbProductIds?: string[]
  stage?: BidProposalStage
}

export async function createBidProposal(payload: BidProposalCreateData): Promise<BidProposalVO> {
  const { data } = await http.post<BidProposalVO>('/bid/proposal/create', payload)
  return data
}

export async function cloneBidProposal(id: string, name?: string): Promise<BidProposalVO> {
  const { data } = await http.post<BidProposalVO>(`/bid/proposal/${id}/clone`, name ? { name } : {})
  return data
}

export async function getBidProposal(id: string): Promise<BidProposalDetailVO> {
  const { data } = await http.get<BidProposalDetailVO>(`/bid/proposal/${id}`)
  return data
}

export async function updateBidProposal(id: string, payload: BidProposalUpdateData): Promise<BidProposalVO> {
  const { data } = await http.put<BidProposalVO>(`/bid/proposal/${id}`, payload)
  return data
}

export async function deleteBidProposal(id: string): Promise<void> {
  await http.delete<null>(`/bid/proposal/${id}`)
}
