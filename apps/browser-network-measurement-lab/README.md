# Browser Network Measurement Lab

浏览器网络测速与质量检测实验平台：将主动测速、被动观测、浏览器原生 API 与第三方测速引擎统一接入同一套实验框架，支持实时展示、横向对比、时间序列分析、本地持久化与实验报告导出。

## 项目目标

- 接入 9 种网络测量方法，并保留各自的原始数据与时间戳。
- 通过统一的实验调度引擎支持独立执行、顺序执行与并行执行。
- 在同一网络环境下对比不同方法的测量结果，明确区分浏览器估算值、主动实测吞吐、业务观测值与请求耗时。
- 支持记录完整实验数据到 IndexedDB，并导出 JSON / CSV。
- 通过可重复实验研究不同方法在弱网环境下的识别能力与响应速度，为真实 Web 业务的网络质量监控提供选型依据。

## 测量方法

| 编号 | 分类 | 方法 | 主要指标 | 数据语义 |
|---|---|---|---|---|
| A01 | 主动测量 | HTTP 下载测速 | 下载速度（窗口吞吐 + 汇总） | 主动实测吞吐 |
| A02 | 主动测量 | HTTP 上传测速 | 上传速度、停滞时间 | 主动实测吞吐 |
| A03 | 主动测量 | HTTP RTT 测量 | RTT、P50/P95、抖动、失败率 | 主动实测延迟 |
| P01 | 被动观测 | Resource Timing | DNS/TCP/TLS/TTFB、传输耗时、资源吞吐 | 业务观测（资源加载） |
| P02 | 被动观测 | Fetch / XHR 监控 | 请求耗时、状态码、成功/失败、数据大小 | 业务观测（请求耗时） |
| P03 | 被动观测 | 上传过程监控 | 上传进度、实时速度、停滞、中断 | 业务观测（上传过程） |
| N01 | 浏览器原生 API | Network Information API | effectiveType、downlink、rtt、saveData | 浏览器估算 |
| N02 | 浏览器原生 API | Navigator Online / Offline | 在线状态、online/offline 事件 | 浏览器连通性状态 |
| C01 | 第三方引擎 | Cloudflare Speed Test | 下载、上传、延迟、抖动、丢包 | 第三方实测（Cloudflare Edge） |

关键语义约定：

- 吞吐量统一使用二进制 Mbps：`字节数 × 8 / 耗时(秒) / 1024 / 1024`。
- HTTP RTT 不等同于 ICMP Ping，会受到连接复用、服务端处理与浏览器调度影响。
- `navigator.connection.downlink / rtt` 是浏览器估算值，不是精确测量结果；不支持时记录 `supported=false / status=unsupported`，不解释为数值 0。
- P01 / P02 会记录平台自身的测速请求，但通过 `isInternalEndpoint` 标记，分析业务网络表现时会自动排除。
- Cloudflare Speed Test 属于主动测速，结果受 Cloudflare Edge 节点和网络路径影响，不等同于访问业务服务器的速度。
- 实验配置中的测速服务器地址、方法参数、时间戳与浏览器环境会随每条记录保存，便于追踪实验条件。

## 功能页面

- **实验控制台（`/`）**：网络状态（在线状态、effectiveType、估算下行带宽/RTT、省流模式）、实时网络指标卡片、实验控制（开始/暂停/恢复/停止/重置）、各测量引擎状态、实时指标曲线。
- **方法对比（`/comparison`）**：9 种方法指标对比表（含数据语义与状态标注）、统一时间序列图（下载/上传/RTT/抖动/丢包率）、当前方法差异摘要。
- **实验配置（`/experiment`）**：实验名称、执行模式（独立/顺序/并行）、测量方法选择、测量参数、Cloudflare 与业务上传模拟开关、当前实验状态与控制。
- **实验报告（`/reports`）**：历史实验列表、实验基本信息、浏览器与设备环境、网络环境信息（N01/N02 事件）、各方法测量结果与统计详情、时间序列图、方法间差异、失败与异常、自动生成实验结论，支持导出 JSON / CSV 与删除历史记录。

## 技术栈

| 层级 | 技术 |
|---|---|
| 前端框架 | React 19 + TypeScript |
| 构建工具 | Vite 8 |
| 样式 | Tailwind CSS 4 |
| 图表 | ECharts 6 |
| 状态管理 | Zustand 5 |
| 本地存储 | IndexedDB（idb） |
| 第三方测速 | `@cloudflare/speedtest` 1.17.0 |
| 测速服务端 | Node.js + Express 5 + tsx |

## 目录结构

本 App 遵循仓库「每个 App 自包含、禁止内部共享 Package」的约束，将设计文档中的 `packages/*` 核心模块组织在 `src/core/*` 内，前端与测速服务端位于同一个自包含目录中：

```text
browser-network-measurement-lab/
├── src/
│   ├── core/
│   │   ├── measurement-model/      # Experiment / Measurement / Observation 统一数据模型与方法注册表
│   │   ├── measurement-core/       # MeasurementEngine / PassiveObserver 接口与监听器工具
│   │   ├── active-measurement/     # A01 / A02 / A03 主动测量引擎
│   │   ├── passive-measurement/    # P01 / P02 / P03 被动观测器与 WebM Blob 生成
│   │   ├── native-network-api/     # N01 / N02 浏览器原生 API 观察器
│   │   ├── cloudflare-adapter/     # C01 Cloudflare Speed Test 适配器
│   │   ├── experiment-engine/      # 实验调度引擎与默认/规范化配置
│   │   ├── data-analysis/          # 统计、方法快照、时间序列、报告结论、JSON/CSV 导出
│   │   ├── storage/                # IndexedDB 数据库与仓储
│   │   └── shared/                 # 环境采集、指标换算、URL、随机载荷、日志前缀工具
│   ├── components/                 # MetricCard、RealtimeChart、MethodPanel、ExperimentControls 等
│   ├── hooks/                      # useNow、useServerHealth
│   ├── pages/                      # dashboard / comparison / experiment / reports
│   ├── stores/                     # Zustand 实验状态管理
│   └── utils/                      # 格式化工具
├── server/
│   └── src/
│       ├── routes/                 # 测速接口路由
│       ├── controllers/            # 下载/上传/ping/health 控制器
│       ├── services/               # 高熵数据流下载、上传字节统计
│       ├── middleware/             # 404 与错误处理
│       ├── app.ts                  # Express 应用（CORS、缓存控制、Timing-Allow-Origin）
│       └── index.ts                # 服务启动与优雅退出
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── README.md
```

## 环境要求

- Node.js `>= 20`（推荐使用仓库 `.nvmrc` 指定版本）
- pnpm（仓库根目录 `package.json` 指定 `pnpm@10.5.2`）

## 安装与启动

### 在仓库中运行

```bash
# 仓库根目录安装依赖（使用根目录统一 pnpm-lock.yaml）
pnpm install

cd apps/browser-network-measurement-lab

# 同时启动测速服务端（8787）与前端（3100，/api 代理到 8787）
pnpm dev
```

打开 <http://localhost:3100>。

### 独立迁移运行

复制本目录到任意位置后，仅依赖本目录文件即可运行：

```bash
cp -r apps/browser-network-measurement-lab /path/to/browser-network-measurement-lab
cd /path/to/browser-network-measurement-lab
pnpm install
pnpm dev
```

### 常用脚本

| 脚本 | 说明 |
|---|---|
| `pnpm dev` | 使用 concurrently 同时启动测速服务端与 Vite 前端 |
| `pnpm dev:web` | 仅启动前端（<http://localhost:3100>） |
| `pnpm dev:server` | 以 watch 模式启动测速服务端（<http://localhost:8787>） |
| `pnpm server` | 启动测速服务端（非 watch） |
| `pnpm typecheck` | 分别检查前端与 `server/` 的 TypeScript 类型 |
| `pnpm build` | 类型检查并构建生产包到 `dist/` |
| `pnpm preview` | 预览生产构建 |

### 环境变量

服务端支持以下环境变量：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `8787` | 测速服务监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `SPEED_SERVER_REGION` | `local` | 记录测速服务部署地域，会随 health / ping / upload 响应返回并保存在测量元数据中 |

前端默认通过 Vite 代理访问同源 `/api`；如果前端与测速服务跨域部署，可在「实验配置 → 测速服务器地址」填写完整地址（例如 `http://localhost:8787`），服务端已开启 CORS。

## 测速服务端 API

| 方法与路径 | 说明 |
|---|---|
| `GET /api/health` | 健康检查，返回服务版本、地域、时间戳、运行时长 |
| `GET /api/speed/download?size=<字节数>` | 流式返回指定大小的高熵二进制数据（默认 1MB，最大 200MB） |
| `POST /api/speed/upload` | 完整消费请求体并统计实际接收字节数，不持久化文件（最大 300MB） |
| `GET /api/speed/ping?t=<cachebuster>` | 轻量级响应，用于 HTTP RTT 测量 |

服务端约束与实现要点：

- 所有 `/api/*` 响应设置 `Cache-Control: no-store, no-cache, must-revalidate`、`Pragma: no-cache`、`Expires: 0`，避免缓存污染测速结果。
- 下载响应返回准确的 `Content-Length`、`Content-Encoding: identity`、`Content-Type: application/octet-stream`，数据来自高熵随机池，不使用压缩中间件。
- 下载与 ping 响应携带 `Server-Timing: server;dur=...` 与 `Timing-Allow-Origin: *`，便于分析服务端处理时间与读取跨域 Timing 信息。
- 上传接口在完整接收请求体后才返回成功，返回 `receivedBytes`、`declaredBytes`、`durationMs` 与服务端接收时间。
- 开启 CORS（`origin: true`），暴露 `Content-Length`、`Server-Timing`、`Timing-Allow-Origin` 响应头。
- 通过下载/上传大小上限避免测试接口被过度滥用；测速服务建议与正式业务服务隔离部署。

## 使用说明

1. 启动 `pnpm dev`，打开 <http://localhost:3100>，确认右上角「测速服务在线」。
2. 进入「实验配置」，选择测量方法、执行模式与参数：
   - 独立执行：只运行所选单一方法（可选 9 种方法中的任意一种）。
   - 顺序执行：主动测速与 P03 业务上传模拟按顺序平分实验持续时间，其余被动/原生观察器全程运行，减少主动测速之间的带宽竞争。
   - 并行执行：所有所选方法同时运行，观察同一时间段内的结果差异（会产生带宽竞争，执行模式会随实验记录保存）。
   - 是否启用 Cloudflare（C01）与业务上传模拟（P03）可通过方法选择或开关控制，二者会保持同步。
3. 返回「实验控制台」点击「开始实验」，实时查看网络状态、指标卡片、引擎状态与曲线；支持暂停、恢复、停止与重置当前数据。
4. 在「方法对比」切换指标查看统一时间序列，并查看当前差异摘要。
5. 实验结束后进入「实验报告」查看历史记录、完整报告章节，并导出 JSON / CSV。
6. 「重置数据」只清空当前页面中的实验数据，不删除 IndexedDB 历史记录；历史记录可在「实验报告」中单独删除。

## 默认实验配置

- 执行模式：并行执行
- 参与方法：A01、A02、A03、P01、P02、N01、N02（C01 与 P03 默认关闭，避免默认产生外部流量与模拟上传）
- 实验持续时间：30 秒
- 下载文件大小：2MB；上传文件大小：1MB
- 主动测速采样间隔：500ms；RTT 测量间隔：1000ms
- 业务上传间隔：3000ms；上传停滞阈值：3000ms；优先使用 WebM Blob
- 测速服务器：留空（当前站点，开发环境经 Vite 代理到 `http://localhost:8787`）

## 统一数据模型与存储

核心对象：

- `Experiment`：实验信息、状态、执行模式、配置、环境快照。
- `Measurement`：主动测量或第三方测速结果（`metric`：download / upload / rtt / jitter / packetLoss；`value` + `unit`；保留 `duration`、`bytesTransferred` 与 `metadata` 原始信息）。
- `Observation`：被动观测与浏览器状态记录（`type`：resource / request / upload / network-info / online-status；`data` 保留各自原始字段）。
- `ExperimentError`：超时、网络失败、上传中断等异常记录（含方法编号、时间、消息与元数据）。

IndexedDB 数据库名为 `browser-network-measurement-lab`，包含 `experiments`、`measurements`、`observations`、`errors` 四个对象仓库，后三者通过 `by-experiment` 索引按实验查询。每条 Measurement / Observation / Error 在产生时即写入本地存储，实验状态变化时更新 Experiment 记录。

## 导出格式

- **JSON**：包含 `schemaVersion`、`exportedAt`、完整 `experiment`（含环境与配置）、`measurements`、`observations`、`errors`，以及 `analysis`（方法快照、差异摘要、自动结论）。保留完整原始数据与时间戳。
- **CSV**：统一宽表，列为 `recordType, experimentId, methodId, timestamp, isoTime, metricOrType, value, unit, durationMs, bytesTransferred, dataJson`，包含 measurement / observation / error 三类行，带 UTF-8 BOM，便于使用 Excel 或 Python 分析。

## 实验设计与弱网验证建议

当前版本已实现需求文档第一期 MVP 与第二期对比能力（测量方法、统一控制台、对比表与时间序列、配置与执行模式、IndexedDB 持久化、JSON/CSV 导出、实验报告）。自动化弱网模拟不在当前实现范围内，可使用外部工具构造受控网络环境并重复实验：

- Chrome DevTools → Network → Throttling（自定义上下行带宽、延迟）。
- Linux `tc netem`（延迟、抖动、丢包、带宽限制）。
- 操作系统级网络流量控制工具或代理工具。

建议实验矩阵：正常网络、高延迟、低带宽、高抖动、丢包、网络中断与恢复、仅限制上行带宽。记录具体模拟工具与配置；浏览器 DevTools 限速、系统级限速与真实网络并不完全等价。

尚未实现（与设计文档第一期范围一致）：多用户与权限、云端实验数据存储、分布式测速服务器、自动化弱网环境模拟、复杂统计分析系统、Ookla / OpenSpeedTest 等其他第三方 SDK。

## 注意事项与已知限制

- **Cloudflare Speed Test**：通过适配器封装为统一 `MeasurementEngine`，保留 SDK 汇总、原始结果（`rawResults`）、SDK 版本与配置；关闭了 `logAimApiUrl` / `logMeasurementApiUrl` 上报。测量计划相较 SDK 默认值缩减（最大 5MB），并通过 `abortTestDuration` 控制最长测试时间。SDK 的 `pause()` 用于暂停当前阶段，并非硬性中止网络请求；适配器停止后会忽略后续回调。
- **P03 WebM Blob**：优先使用 canvas + MediaRecorder 生成短视频 WebM Blob；浏览器不支持 MediaRecorder 或录制失败时，自动降级为随机二进制 Blob（`blobSource` 字段记录来源）。模拟上传发送到 `/api/speed/upload`。
- **跨域 Timing 信息**：跨域资源需要服务端返回 `Timing-Allow-Origin`，否则 P01 的 DNS/TCP/TLS/TTFB 等字段可能不可见；`transferSize` 受缓存与浏览器实现影响。
- **N01 兼容性**：Network Information API 主要在 Chromium 系浏览器可用；Firefox / Safari 等可能不支持，平台会记录 `unsupported` 而不是 0。
- **P02 监控范围**：通过封装 `window.fetch` 与 `XMLHttpRequest` 采集请求；P02 停止时会恢复原始实现。平台内部测速请求通过 `isInternalEndpoint` 标记，业务统计会排除它们。
- **实验暂停**：暂停时主动测量引擎暂停、实验计时冻结；被动观察器（P01/P02/N01/N02）继续监听；P03 会产生流量，暂停时停止并在恢复时重新启动。
- **生产部署**：`pnpm build` 产物位于 `dist/`，需与测速服务同源部署或通过「测速服务器地址」配置跨域地址；测速服务端口与地域可通过环境变量配置。
- **数据量**：长时间实验会产生大量采样与观测记录，IndexedDB 写入通过队列串行执行；建议按实验及时导出并清理不需要的历史记录。

## 相关文档

本 App 对应仓库 `docs/browser-network-measurement-lab.md` 中的设计方案。README 已包含独立运行所需全部信息，不依赖仓库根目录文档。
