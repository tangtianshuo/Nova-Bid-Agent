import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'

import LoginView from './index.vue'

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
  RouterLink: {
    props: ['to'],
    template: '<a :href="to"><slot /></a>',
  },
}))

function mountLogin() {
  const pinia = createPinia()
  setActivePinia(pinia)
  return mount(LoginView, {
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        RouterLink: {
          props: ['to'],
          template: '<a :href="to"><slot /></a>',
        },
      },
    },
  })
}

describe('LoginView（nova-bid-agent 品牌登录门面）', () => {
  it('应展示 nova-bid-agent 品牌名、定位标语与专属 Logo 图片', () => {
    const wrapper = mountLogin()

    expect(wrapper.text()).toContain('nova-bid-agent')
    expect(wrapper.text()).toContain('AI 驱动的智能招投标编标工作台')
    expect(wrapper.find('img[alt="nova-bid-agent"]').exists()).toBe(true)
  })

  it('应严格保留登录表单 e2e 文案契约', () => {
    const wrapper = mountLogin()

    expect(wrapper.find('input[placeholder="请输入登录账号"]').exists()).toBe(true)
    expect(wrapper.find('input[placeholder="请输入登录密码"]').exists()).toBe(true)
    const submitBtn = wrapper.find('button[type="submit"]')
    expect(submitBtn.exists()).toBe(true)
    expect(submitBtn.text().trim()).toBe('登 录')
  })
})
