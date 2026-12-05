import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import NovaLogo from './NovaLogo.vue'

const pushMock = vi.fn()
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: pushMock }),
}))

describe('NovaLogo', () => {
  beforeEach(() => {
    pushMock.mockReset()
  })

  it('应渲染 nova-bid-agent 品牌名、AI 标识与 Logo 图片，点击可跳回首页', async () => {
    const wrapper = mount(NovaLogo)

    expect(wrapper.text()).toContain('nova-bid-agent')
    expect(wrapper.text()).toContain('AI')
    const img = wrapper.find('img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('alt')).toBe('nova-bid-agent')

    await wrapper.trigger('click')
    expect(pushMock).toHaveBeenCalledWith('/home')
  })
})
