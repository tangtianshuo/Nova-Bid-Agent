/*
 * 作者: Antigravity
 * 创建: 2026-11-27
 *
 * 描述: 租户级暗标排版样式方案库接口
 */
import { http } from '../http'
import type { BidStyleConfig, BidStylePresetVO } from './types'

export interface BidStylePresetCreateData {
  name: string
  isDefault?: boolean
  styleConfig?: Partial<BidStyleConfig>
}

export interface BidStylePresetUpdateData extends BidStylePresetCreateData {
  id: string
}

export async function listBidStylePresets(): Promise<BidStylePresetVO[]> {
  const { data } = await http.get<BidStylePresetVO[]>('/bid/style-preset')
  return data
}

export async function createBidStylePreset(payload: BidStylePresetCreateData): Promise<BidStylePresetVO> {
  const { data } = await http.post<BidStylePresetVO>('/bid/style-preset', payload)
  return data
}

export async function updateBidStylePreset(payload: BidStylePresetUpdateData): Promise<BidStylePresetVO> {
  const { data } = await http.put<BidStylePresetVO>('/bid/style-preset', payload)
  return data
}

export async function deleteBidStylePreset(id: string): Promise<void> {
  await http.delete<null>(`/bid/style-preset/${id}`)
}
