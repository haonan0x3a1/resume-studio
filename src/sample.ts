import { type Doc, preset, item, bullet, contact, section, type Style } from './model'

// Fictional content only. The sample has no relationship to the local library.
export function sample(style: Style = preset()): Doc {
  return {
    style,
    profile: {
      name: '林知夏',
      title: '产品设计师',
      contacts: [
        contact('email', 'zhixia@example.com'),
        contact('phone', '138 0000 0000'),
        contact('location', '杭州'),
        contact('link', '作品集', 'https://example.com/portfolio'),
      ],
    },
    sections: [
      section('work', [
        item({
          title: '栖野互动',
          right: '杭州',
          subtitle: '高级产品设计师 · 协作工具',
          period: '2023.04 – 至今',
          bullets: [
            bullet('负责团队知识库的交互设计，访谈 18 个团队，整理从资料收集到分享的常见障碍。'),
            bullet(
              '将分散的权限设置合并到分享面板，补充访问预览和到期提醒。上线后，权限相关工单减少 32%。',
            ),
            bullet('与工程师共建 46 个组件，补齐键盘操作和多语言规范，支持三个产品团队独立交付。'),
          ],
        }),
        item({
          title: '岛屿科技',
          right: '上海',
          subtitle: '产品设计师 · 移动端',
          period: '2020.07 – 2023.03',
          bullets: [
            bullet('负责读书应用的书架、批注和检索体验。将用户在书中标记的段落整理为可回顾的阅读卡片。'),
            bullet('主导两轮可用性测试，将首次创建笔记的操作从 7 步精简到 3 步。'),
          ],
        }),
      ]),
      section('projects', [
        item({
          title: '拾页 · 个人阅读档案',
          period: '2024.03 – 2024.10',
          url: 'https://example.com/reader',
          bullets: [
            bullet(
              '为跨设备阅读的人设计统一的笔记整理方式，支持按作者、书名和主题回顾摘录。',
              '项目目标：',
            ),
            bullet(
              '用可交互原型对比时间线与主题卡片，跟踪 24 位测试用户四周，根据反馈优化搜索和标签。',
              '我的贡献：',
            ),
          ],
        }),
        item({
          title: '城市漫游指南',
          period: '2022.05 – 2022.09',
          bullets: [
            bullet('和独立书店共同绘制街区路线，完成地图样式、店铺卡片与步行导航设计。'),
            bullet('为视力较弱的读者提供高对比度模式与可调字号，在 12 家书店开放体验。'),
          ],
        }),
      ]),
      section('education', [
        item({
          title: '南川大学',
          right: '学士',
          subtitle: '工业设计',
          period: '2016.09 – 2020.06',
          note: '专业方向为人机交互、信息设计与设计研究。',
        }),
      ]),
      section('bullets', [
        item({ note: '设计与原型 · Figma、Sketch、Framer、After Effects' }),
        item({ note: '研究与协作 · 可用性测试、用户访谈、设计系统、基础 HTML 与 CSS' }),
      ]),
    ],
  }
}
