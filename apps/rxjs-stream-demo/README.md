# RxJS Stream Lab (`rxjs-stream-demo`)

> RxJS 技术分享配套交互演示工程：**从事件监听到响应式数据流**

## 1. Demo 介绍

本应用为 60 分钟《RxJS：复杂异步事件与数据流的组织方式》技术分享提供可现场操作的双模式对照演示台，使用纯 TypeScript + Vite + RxJS + Tailwind CSS 构建，不引入额外前端框架，专注展示 RxJS 如何组织、组合与控制复杂异步数据流。

## 2. 演示目标与模块结构

| 模块 | 对应分享阶段 | 核心演示内容 |
|---|---|---|
| `00-concepts` | 第一、二部分（15 分钟） | 简单点击对比、Observable / Observer / `subscribe` / Subscription 生命周期、Operator `pipe` 管道、Subject 多播广播 |
| `01-search` | 第三部分 · 案例一（12 分钟） | 搜索系统：原生 `setTimeout + AbortController` vs RxJS `debounceTime + distinctUntilChanged + switchMap`，支持自定义延迟制造请求竞态 |
| `02-dashboard` | 第四部分 · 案例二（12 分钟） | 实时监控大屏：4 个独立数据源（CPU 1s、内存 3s、在线用户与告警 WebSocket），`combineLatest` 组合与 `bufferTime(5000)` / `scan` 切换 |
| `03-autosave` | 第五部分 · 案例三（12 分钟） | 在线文档自动保存：`merge` 汇聚防抖 / 周期 / 手动保存，支持 `concatMap` / `switchMap` / `mergeMap` 并发策略与接口失败恢复 |
| `04-boundaries` | 第六部分（9 分钟） | 三大 Map 操作符实时并发沙盒、核心操作符速查矩阵、RxJS 与原生 JS 适用边界决策表、7 道听众检验问答 |

## 3. 环境要求

- Node.js >= 20
- npm 或 pnpm

## 4. 安装与启动

```bash
cd apps/rxjs-stream-demo
npm install
npm run dev
```

构建检查：

```bash
npm run build
```

## 5. 现场演示提示

- **搜索竞态**：在「案例一 · 搜索系统」选择「制造竞态（首请求慢，后续快）」，点击「自动输入 `r → rx → rxjs`」，观察请求记录表与结果区如何处理乱序返回的响应。
- **监控聚合**：在「案例二 · 实时监控」点击「暂停单个数据源」或切换 `bufferTime(5000)` 均值批处理，对比页面渲染次数差异。
- **保存顺序**：在「案例三 · 自动保存」将接口延迟调至 `1800ms` 以上并点击「连续触发 3 次保存」，分别在 `concatMap`、`switchMap`、`mergeMap` 下观察任务泳道执行顺序。
