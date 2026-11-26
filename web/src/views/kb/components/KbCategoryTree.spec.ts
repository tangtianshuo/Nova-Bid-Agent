import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { describe, expect, it, vi } from 'vitest'

import { getKbCategoryTree } from '@/api/kb/category'

import KbCategoryTree from './KbCategoryTree.vue'

vi.mock('@/api/kb/category', () => ({
  getKbCategoryTree: vi.fn(async () => [
    {
      id: 'cat-1',
      kbType: 'doc',
      parentId: null,
      name: '施工方案',
      sort: 1,
      children: [
        { id: 'cat-2', kbType: 'doc', parentId: 'cat-1', name: '桥梁工程', sort: 1, children: [] },
      ],
    },
  ]),
  createKbCategory: vi.fn(),
  updateKbCategory: vi.fn(),
  deleteKbCategory: vi.fn(),
}))

describe('KbCategoryTree', () => {
  it('挂载时按 kbType 拉取目录树并支持点击切换全部与指定目录', async () => {
    const wrapper = mount(KbCategoryTree, {
      props: {
        kbType: 'doc',
        modelValue: undefined,
      },
      global: {
        plugins: [ElementPlus],
        directives: {
          hasPermi: () => {},
        },
      },
    })

    await flushPromises()
    expect(getKbCategoryTree).toHaveBeenCalledWith('doc')
    expect(wrapper.text()).toContain('全部')
    expect(wrapper.text()).toContain('施工方案')
    expect(wrapper.text()).toContain('桥梁工程')

    const allBtn = wrapper.find('.kb-cat-all')
    await allBtn.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([undefined])
  })
})
