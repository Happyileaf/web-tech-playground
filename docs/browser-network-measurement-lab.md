# Browser Network Measurement Lab

**项目名称：** Browser Network Measurement Lab  
**建议仓库名称：** `browser-network-measurement-lab`  
**项目类型：** 浏览器网络测速与质量检测实验平台  
**文档状态：** 设计方案

---

# 一、项目背景

在 Web 应用中，网络质量直接影响页面加载、接口请求、文件上传、音视频传输等业务体验。

浏览器提供了多种网络检测能力，包括：

- Network Information API：获取浏览器估算的网络连接信息。
- Performance API：观察实际资源请求的传输情况。
- Fetch / XMLHttpRequest：通过业务请求观察网络表现。
- 主动网络测速：通过主动发送请求测量上下行吞吐量、延迟等指标。
- 第三方测速 SDK：使用成熟的网络测速引擎获取网络质量数据。

不同检测方式的测量原理、数据来源、精度、实时性和资源开销存在差异。

例如：

- Network Information API 可以提供浏览器估算的下行带宽，但不能直接测量上行带宽。
- HTTP 主动测速可以测量实际数据传输吞吐量，但会产生额外的网络流量。
- 被动监控可以观察真实业务请求的网络表现，但无法在没有业务流量时持续获得吞吐量。
- Cloudflare Speed Test 提供了一套独立的网络测速实现，但其测量结果受到测速服务器和网络路径的影响。

因此，有必要建立一个独立的实验平台，将不同网络测量方法统一接入，在相同或可控的网络环境下进行横向对比。

# 二、项目目标

建设一个浏览器网络测速与质量检测实验室，用于研究、验证和对比不同网络测量方法。

核心目标：

1. 接入多种网络测量方法，包括主动测速、被动监控、浏览器原生 API 和第三方测速 SDK。
2. 提供统一的实验控制能力，可以选择不同测量方法执行实验。
3. 实时展示各测量方法的检测结果。
4. 在相同网络环境下对比不同方法的测量结果。
5. 支持模拟不同网络环境，研究各种方法对弱网的识别能力。
6. 记录完整实验数据，支持后续分析和导出。
7. 为实际 Web 业务选择合适的网络质量检测方案提供依据。

## 2.1 核心研究问题

项目重点研究以下问题：

- 不同测速方法测量出来的网速为什么存在差异？
- 哪种方法更适合实时检测网络质量？
- Network Information API 的估算结果是否能够反映真实网络状况？
- 主动测速与被动监控各自适合什么场景？
- Cloudflare Speed Test 与自建测速服务的结果有什么差异？
- 不同方法对上行带宽变化的敏感程度如何？
- 网络发生波动时，哪种方法能够最快发现异常？
- 主动测速是否会影响正常业务请求？
- 不同浏览器和操作系统对网络检测能力有什么影响？

# 三、测量方法体系

项目将网络测量方法划分为四大类。

## 3.1 主动测量（Active Measurement）

主动向服务器发送网络请求，通过实际数据传输情况计算网络指标。

特点：

- 可以主动控制测量过程。
- 可以测量下载和上传吞吐量。
- 可以控制测试数据大小、频率和持续时间。
- 会产生额外的网络流量。
- 测量结果受到测速服务器和网络路径影响。

### A01. HTTP 下载测速

通过 HTTP 请求下载指定大小的测试文件，计算实际下载吞吐量。

测量内容：

- 下载数据量。
- 下载耗时。
- 平均下载速度。
- 不同时间窗口内的下载速度。
- 下载失败和超时情况。

计算公式：

`下载速度(Mbps) = 下载字节数 × 8 / 耗时(秒) / 1024 / 1024`

可配置参数：

- 下载文件大小。
- 测速服务器地址。
- 测试持续时间。
- 是否禁用缓存。
- 采样方式。

### A02. HTTP 上传测速

通过 HTTP POST 请求向服务端上传指定大小的数据，计算实际上传吞吐量。

测量内容：

- 上传数据量。
- 上传耗时。
- 平均上传速度。
- 实时上传速度。
- 上传失败次数。
- 上传停滞时间。

重点研究：

- 不同上传文件大小对测速结果的影响。
- 不同上传带宽限制下的检测效果。
- 弱网环境下上传是否容易中断。
- 上传速度是否能够反映真实业务体验。

建议使用 XMLHttpRequest 的 `upload.onprogress` 监听上传进度。

### A03. HTTP RTT 测量

通过周期性发送轻量级 HTTP 请求，计算请求往返时间。

测量内容：

- 单次 RTT。
- 平均 RTT。
- P50 / P95 RTT。
- RTT 最大值和最小值。
- RTT 波动程度。
- 请求超时率。
- 请求失败率。

需要注意：HTTP RTT 不等同于 ICMP Ping。它还会受到 HTTP 连接复用、服务器处理时间和浏览器调度等因素影响。

---

## 3.2 被动观测（Passive Measurement）

不主动产生额外的测速流量，而是利用实际业务请求观察网络表现。

特点：

- 基于真实业务流量。
- 不需要专门发送测速请求。
- 能够反映实际业务体验。
- 测量结果受到业务请求类型和数据量影响。
- 没有业务流量时，无法持续获得有效的吞吐量数据。

### P01. Resource Timing

通过 Performance API 观察浏览器资源请求。

采集内容：

- 请求开始时间。
- DNS 查询耗时。
- TCP 连接耗时。
- TLS 握手耗时。
- 请求发送时间。
- 首字节时间。
- 响应结束时间。
- 传输数据量。
- 资源请求耗时。

重点研究：

- 不同资源请求的耗时差异。
- 网络波动对资源加载的影响。
- 不同资源大小下的传输速度。
- 真实资源加载是否能够反映网络质量。

注意：

- 跨域资源需要服务端配置 `Timing-Allow-Origin`，否则部分 Timing 信息可能不可见。
- `transferSize` 等字段可能受到缓存和浏览器实现影响。
- 请求总耗时不等于纯网络传输耗时。

### P02. Fetch / XHR 请求监控

通过封装 Fetch 和 XMLHttpRequest，采集真实业务请求的网络表现。

采集内容：

- 请求 URL。
- 请求开始时间。
- 请求结束时间。
- 请求耗时。
- 请求状态码。
- 请求成功或失败。
- 请求数据大小。
- 响应数据大小。
- 超时情况。

重点研究：

- 不同接口的请求耗时。
- 网络异常时请求失败率的变化。
- 请求耗时与实际网络 RTT 的关系。
- 不同接口大小对传输时间的影响。

注意：请求耗时包含网络传输、服务器处理、浏览器调度等多个因素，不能直接作为网速指标。

### P03. 上传过程监控

模拟真实业务文件上传，持续观察上传过程。

测量内容：

- 文件大小。
- 上传进度。
- 已上传字节数。
- 单位时间上传字节数。
- 实时上传速度。
- 上传完成耗时。
- 上传停滞时间。
- 上传失败和中断情况。

重点研究：

- 上行带宽变化是否能够及时反映在上传进度中。
- 上传停滞是否能够识别弱网。
- 上传速度与主动测速结果的差异。
- 不同文件大小对上传检测效果的影响。

建议提供 WebM Blob 上传模拟，以贴近视频录制和视频上传等实际业务场景。

---

## 3.3 浏览器原生 API（Browser Native API）

直接使用浏览器提供的网络状态和网络连接信息，不主动产生测速流量。

特点：

- 无需额外测速请求。
- 获取成本低。
- 可以监听部分网络状态变化。
- 依赖浏览器实现。
- 不同浏览器之间存在兼容性差异。

### N01. Network Information API

通过 `navigator.connection` 获取浏览器估算的网络连接信息。

主要字段：

| 字段 | 含义 | 单位 |
|---|---|---|
| `effectiveType` | 估算的有效网络类型 | 字符串 |
| `downlink` | 估算下行带宽 | Mbps |
| `rtt` | 估算往返时延 | ms |
| `saveData` | 用户是否开启省流模式 | Boolean |

`effectiveType` 可能包含：

- slow-2g
- 2g
- 3g
- 4g

主要功能：

1. 获取当前网络连接信息。
2. 定期记录当前网络估算值。
3. 监听 `change` 事件。
4. 记录网络信息变化时间。
5. 将估算结果与实际测速结果进行对比。

重点研究：

- `downlink` 与 HTTP 实际下载速度的相关性。
- `rtt` 与 HTTP RTT 的相关性。
- 网络变化时 `change` 事件是否及时触发。
- 网络变差时 `effectiveType` 是否及时变化。
- 不同浏览器对 Network Information API 的支持情况。

示例：

```typescript
const connection = navigator.connection;

function collectNetworkInfo() {
  return {
    timestamp: Date.now(),
    effectiveType: connection?.effectiveType ?? null,
    downlink: connection?.downlink ?? null,
    rtt: connection?.rtt ?? null,
    saveData: connection?.saveData ?? null,
  };
}

connection?.addEventListener('change', () => {
  console.log(collectNetworkInfo());
});
```

注意事项：

- Network Information API 并非所有浏览器都支持。
- 应通过特性检测判断是否可用。
- 不支持时记录 `unsupported`，不能将其解释为数值 0。
- `downlink` 和 `rtt` 是浏览器估算值，不是精确测速结果。
- 不提供直接的上行带宽测量能力。

### N02. Navigator Online / Offline

通过 `navigator.onLine` 和浏览器在线状态事件观察网络连通性变化。

采集内容：

- 当前 `navigator.onLine` 状态。
- online 事件。
- offline 事件。
- 状态变化时间。

示例：

```typescript
window.addEventListener('online', () => {
  console.log('Browser Online');
});

window.addEventListener('offline', () => {
  console.log('Browser Offline');
});
```

重点研究：

- 网络断开时事件触发是否及时。
- 网络恢复时事件触发是否及时。
- `navigator.onLine` 与实际业务服务器连通性是否一致。
- 网络恢复后业务请求是否能够正常执行。

注意：`navigator.onLine` 只代表浏览器对网络连接状态的判断，不代表一定能够访问业务服务器。

---

## 3.4 第三方测速引擎（Third-party Measurement Engine）

接入成熟的第三方测速 SDK，作为独立的测量实现。

### C01. Cloudflare Speed Test

使用 Cloudflare 提供的 Speed Test JavaScript SDK。

参考：

- GitHub：https://github.com/cloudflare/speedtest
- 在线测速：https://speed.cloudflare.com/

主要测量内容：

- 下载速度。
- 上传速度。
- 网络延迟。
- 抖动。
- SDK 实际提供的其他测量结果。

主要研究：

- Cloudflare 测量结果与自建 HTTP 测速结果的差异。
- Cloudflare 测量结果与真实业务上传速度的差异。
- 不同网络环境下的测量表现。
- 测速过程中的流量消耗。
- 测速持续时间和资源开销。

注意事项：

1. Cloudflare Speed Test 本身属于主动测速。
2. 测量结果受到 Cloudflare Edge 节点和网络路径影响。
3. 不应将其结果直接视为访问业务服务器时的网络速度。
4. 应保留 SDK 原始结果，方便后续分析。
5. 应记录 SDK 版本、测试配置和执行时间。

### 后续可扩展的第三方引擎

- Ookla Speedtest SDK。
- OpenSpeedTest。

这些方案不要求第一期全部接入，应先完成统一测量引擎架构。

---

# 四、测量方法总览

| 编号 | 分类 | 测量方法 | 主要指标 |
|---|---|---|---|
| A01 | 主动测量 | HTTP 下载测速 | 下载速度 |
| A02 | 主动测量 | HTTP 上传测速 | 上传速度 |
| A03 | 主动测量 | HTTP RTT 测量 | RTT、超时率 |
| P01 | 被动观测 | Resource Timing | 资源传输耗时 |
| P02 | 被动观测 | Fetch / XHR 监控 | 请求耗时、成功率 |
| P03 | 被动观测 | 上传过程监控 | 上传速度、停滞 |
| N01 | 浏览器原生 API | Network Information API | downlink、rtt、effectiveType |
| N02 | 浏览器原生 API | Navigator Online / Offline | 在线状态 |
| C01 | 第三方引擎 | Cloudflare Speed Test | 下载、上传、延迟等 |

---

# 五、功能架构

项目采用：

**统一实验控制中心 + 独立测量引擎 + 统一数据模型 + 数据分析与可视化。**

## 5.1 整体架构

```text
                 Experiment Controller
                           |
             实验创建 / 配置 / 执行 / 停止
                           |
          +----------------+----------------+
          |                |                |
     Active Engine    Passive Observer   Native API
          |                |                |
     HTTP Download    Resource Timing    Network Info
     HTTP Upload      Fetch / XHR        Navigator Online
     HTTP RTT         Upload Monitor
          |                |                |
          +----------------+----------------+
                           |
                 Third-party Engine
                           |
                  Cloudflare Speed Test
                           |
                           |
                 Measurement Model
                           |
             +-------------+-------------+
             |             |             |
         Real-time      Data Storage   Data Analysis
         Dashboard          |             |
             |              |             |
             +--------------+-------------+
                           |
                 Comparison / Reports
```

## 5.2 架构设计原则

### 原则一：测量方法独立

不同测量方法独立实现，不应将所有逻辑写在一个页面或 Hook 中。

### 原则二：统一数据模型

不同测量方法通过统一的数据模型输出结果，便于展示、保存和分析。

### 原则三：测量与实验解耦

测量引擎只负责测量，实验引擎负责组织和调度。

### 原则四：保留原始数据

不能只保存最终统计结果。需要保留测量过程中的原始数据和时间戳。

### 原则五：支持扩展

后续增加新的测速 SDK 或测量方法时，不需要修改核心实验框架。

# 六、核心功能设计

项目包含四个主要页面。

## 6.1 实验控制台（Dashboard）

项目首页，用于实时观察当前网络质量。

展示内容：

### 网络状态

- 浏览器在线状态。
- Network Information API 网络类型。
- 当前估算下行带宽。
- 当前估算 RTT。
- 省流模式状态。

### 实时网络指标

- 下载速度。
- 上传速度。
- RTT。
- 抖动。
- 请求失败率。
- 上传停滞状态。

### 实验控制

- 开始实验。
- 暂停实验。
- 恢复实验。
- 停止实验。
- 重置数据。

### 运行状态

展示各测量引擎的状态：

- 未启动。
- 初始化中。
- 运行中。
- 已暂停。
- 已完成。
- 已停止。
- 执行失败。

## 6.2 方法对比（Comparison）

项目的核心页面。

同时展示多种测量方法的检测结果。

建议提供以下对比能力：

### 指标对比

| 测量方法 | 下载速度 | 上传速度 | RTT | 状态 |
|---|---|---|---|---|
| HTTP 主动测速 | 实时值 | 实时值 | 实时值 | 运行中 |
| Resource Timing | 业务观测值 | — | — | 监听中 |
| Fetch / XHR | — | — | 请求耗时 | 监听中 |
| Upload Monitor | — | 实时值 | — | 运行中 |
| Network Information API | 估算值 | — | 估算值 | 监听中 |
| Navigator Online | — | — | — | 监听中 |
| Cloudflare | 测试结果 | 测试结果 | 测试结果 | 运行中 |

### 时间序列对比

支持选择指标，并将不同测量方法的结果绘制到同一张时间序列图中。

例如：

- 横轴：时间。
- 纵轴：Mbps。
- 曲线：HTTP 下载测速、Cloudflare、Network Information API。

通过曲线观察：

- 不同方法测量值之间的差异。
- 网络发生变化时各方法的响应速度。
- 不同方法的测量稳定性。
- 不同方法是否存在明显的滞后。

需要注意：不同来源的指标应明确标注，例如估算带宽与实际吞吐量不能被误认为是完全相同的测量值。

## 6.3 实验配置（Experiment）

支持创建和配置实验。

配置内容：

### 测量方法

选择参与本次实验的测量方法。

### 测量参数

- 下载文件大小。
- 上传文件大小。
- RTT 测量间隔。
- 主动测速采样间隔。
- 实验持续时间。
- 测速服务器。
- 是否启用 Cloudflare。
- 是否启用业务模拟。

### 执行模式

**独立执行模式**

只运行指定测量方法，适合研究单个方法的测量特性。

**顺序执行模式**

按照指定顺序依次执行不同测量方法，减少主动测速之间的带宽竞争。

**并行执行模式**

多个测量方法同时运行，观察同一时间段内的测量结果差异。

注意：并行主动测速会产生带宽竞争，必须记录执行模式，并将其作为实验条件的一部分。

## 6.4 实验报告（Reports）

每次实验完成后，生成实验报告。

报告内容：

- 实验基本信息。
- 浏览器和设备环境。
- 网络环境信息。
- 参与的测量方法。
- 测量配置。
- 各方法测量结果。
- 测量结果时间序列。
- 方法间测量差异。
- 测量失败和异常。
- 实验结论。

支持导出：

- JSON：保留完整实验数据。
- CSV：便于使用 Excel 或 Python 进行分析。

---

# 七、统一数据模型

不同测量方法的输出格式不同，需要建立统一的数据模型。

建议区分三种核心对象：

1. Experiment：实验信息。
2. Measurement：主动测量或测速结果。
3. Observation：被动观测或浏览器状态记录。

不能将所有数据都强行转换成网速。

## 7.1 Experiment

```typescript
interface Experiment {
  id: string;

  name: string;

  startTime: number;

  endTime?: number;

  status:
    | 'pending'
    | 'running'
    | 'paused'
    | 'completed'
    | 'stopped'
    | 'failed';

  executionMode:
    | 'independent'
    | 'sequential'
    | 'parallel';

  config: Record<string, unknown>;

  environment: ExperimentEnvironment;
}
```

## 7.2 ExperimentEnvironment

```typescript
interface ExperimentEnvironment {
  userAgent: string;

  browser?: string;

  operatingSystem?: string;

  connection?: {
    effectiveType?: string | null;

    downlink?: number | null;

    rtt?: number | null;

    saveData?: boolean | null;
  };

  online: boolean;

  timestamp: number;
}
```

## 7.3 Measurement

表示一次主动测量或第三方测速结果。

```typescript
interface Measurement {
  id: string;

  experimentId: string;

  methodId: string;

  timestamp: number;

  metric:
    | 'download'
    | 'upload'
    | 'rtt'
    | 'jitter'
    | 'packetLoss';

  value: number;

  unit: 'Mbps' | 'ms' | '%';

  duration?: number;

  bytesTransferred?: number;

  metadata?: Record<string, unknown>;
}
```

## 7.4 Observation

表示实际业务请求、资源加载或浏览器状态观察结果。

```typescript
interface Observation {
  id: string;

  experimentId: string;

  methodId: string;

  timestamp: number;

  type:
    | 'resource'
    | 'request'
    | 'upload'
    | 'network-info'
    | 'online-status';

  data: Record<string, unknown>;
}
```

## 7.5 MeasurementStatus

```typescript
type MeasurementStatus =
  | 'idle'
  | 'initializing'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'error';
```

设计原则：

- 原始数据不能丢失。
- 不同测量方法应保留各自的原始字段。
- 统一字段只负责公共信息和分析维度。
- 不适用的指标应省略或标记为不支持，而不是填入 0。
- 估算值、实际测量值、业务观测值必须能够区分。

---

# 八、测量引擎接口设计

建议所有主动测量引擎实现统一接口。

```typescript
interface MeasurementEngine {
  id: string;

  name: string;

  start(): Promise<void>;

  pause(): void;

  stop(): void;

  onMeasurement(
    callback: (record: Measurement) => void
  ): void;

  onStatusChange(
    callback: (status: MeasurementStatus) => void
  ): void;
}
```

被动监控和浏览器原生 API 属于持续观察机制，建议独立抽象。

```typescript
interface PassiveObserver {
  id: string;

  name: string;

  start(): void;

  stop(): void;

  subscribe(
    callback: (record: Observation) => void
  ): () => void;
}
```

浏览器原生 API 也可以使用独立的 Observer 接口。

Cloudflare Speed Test 通过适配器封装成 MeasurementEngine，不让 Cloudflare SDK 的具体接口侵入实验控制中心。

这样可以实现：

- 测量引擎独立运行。
- 实验控制中心统一管理。
- 数据统一输出。
- 新增测量方法不影响其他模块。

---

# 九、测速服务端设计

主动测速需要配套服务端。

建议使用 Node.js + Express，提供简单的测试接口。

```text
GET  /api/speed/download?size=1048576

POST /api/speed/upload

GET  /api/speed/ping

GET  /api/health
```

## 9.1 下载接口

功能：

- 根据请求参数返回指定大小的二进制数据。
- 支持较大的测试文件。
- 禁用缓存。
- 避免数据压缩对测速结果产生干扰。
- 返回正确的 Content-Length。

建议使用不可压缩或高熵数据，避免压缩导致实际传输字节数与预期不一致。

## 9.2 上传接口

功能：

- 接收浏览器上传的数据。
- 完整消费请求体。
- 记录实际接收字节数。
- 上传完成后返回结果。
- 不持久化测试文件。

注意：必须在服务端完整接收数据后才返回成功，不能只根据请求头或请求开始时间判断上传完成。

## 9.3 RTT 接口

功能：

- 返回轻量级响应。
- 禁止缓存。
- 尽量减少服务端处理开销。
- 支持高频请求。

## 9.4 服务端注意事项

- 测速服务应与正式业务服务隔离。
- 记录测速服务器的部署地域。
- 支持跨域请求。
- 避免 CDN 缓存污染测试结果。
- 记录服务端接收和处理时间。
- 避免测试接口被滥用。

---

# 十、实验设计

实验平台需要支持可重复的网络环境实验。

## 10.1 网络环境实验矩阵

| 实验场景 | 网络特征 | 研究目标 |
|---|---|---|
| 正常网络 | 低延迟、高带宽 | 获取基准结果 |
| 高延迟 | RTT 增大 | 观察延迟检测能力 |
| 低带宽 | 限制上下行带宽 | 观察弱网识别能力 |
| 高抖动 | 延迟随机变化 | 观察稳定性 |
| 丢包 | 人为引入丢包 | 观察丢包检测能力 |
| 网络中断 | 断开网络 | 观察断网识别 |
| 网络恢复 | 中断后恢复 | 观察恢复检测 |
| 上传受限 | 仅限制上行带宽 | 观察上传检测能力 |

可以使用以下工具：

- Chrome DevTools Network Throttling。
- Linux `tc netem`。
- 操作系统级网络流量控制工具。

需要注意：浏览器开发者工具的限速能力、操作系统级限速和真实网络环境并不完全等价，应记录具体的模拟工具和配置。

## 10.2 测量方法对比实验

建议至少包含以下实验：

| 编号 | 实验内容 | 研究重点 |
|---|---|---|
| E01 | 正常网络下各方法对比 | 基准结果差异 |
| E02 | 不同带宽下测速 | 弱网识别能力 |
| E03 | 不同 RTT 下测速 | 延迟敏感性 |
| E04 | 短时间网络波动 | 异常响应速度 |
| E05 | 网络中断与恢复 | 状态识别能力 |
| E06 | 视频上传场景 | 真实业务适用性 |
| E07 | 多种方法并行 | 测量之间的相互干扰 |
| E08 | 不同浏览器对比 | 浏览器兼容性 |
| E09 | Network Information API 与主动测速对比 | 浏览器估算值的有效性 |
| E10 | 不同网络路径对比 | 测速服务器的影响 |

## 10.3 评价维度

| 评价维度 | 说明 |
|---|---|
| 测量准确性 | 与受控网络条件或实际传输结果的差异 |
| 检测灵敏度 | 网络变差后能否及时发现 |
| 检测延迟 | 从网络异常发生到检测到异常的时间 |
| 稳定性 | 连续测量结果的波动程度 |
| 资源开销 | 测速消耗的流量、CPU、内存 |
| 业务干扰 | 是否影响正常业务请求 |
| 兼容性 | 不同浏览器是否支持 |
| 可用性 | 测量失败、超时和异常情况 |

需要区分不同测量方式的评价标准：

- 主动测速重点评价吞吐量测量能力。
- 被动监控重点评价真实业务网络表现的反映能力。
- Network Information API 重点评价浏览器估算信息的有效性和变化响应能力。
- 第三方测速引擎重点评价独立测速结果、稳定性和资源开销。

不能简单地用一个准确率指标评价所有方法。

---

# 十一、技术栈

建议采用 React + TypeScript 的前端技术栈，配合轻量级 Node.js 测速服务。

| 层级 | 技术 | 用途 |
|---|---|---|
| 前端框架 | React | 实验平台 |
| 开发工具 | Vite | 构建和开发 |
| 编程语言 | TypeScript | 类型约束 |
| UI | Ant Design 或 shadcn/ui | 界面组件 |
| 图表 | ECharts | 实时曲线和统计图 |
| 状态管理 | Zustand | 实验状态管理 |
| 主动测速 | 自研 HTTP 测速引擎 | 下载、上传、RTT |
| 被动监控 | Performance API、Fetch、XHR | 业务请求观测 |
| 浏览器原生 API | Network Information API | 网络信息采集 |
| 第三方测速 | Cloudflare Speed Test | 第三方测速 |
| 本地存储 | IndexedDB | 实验数据持久化 |
| 服务端 | Node.js + Express | 测速接口 |

## 11.1 Cloudflare SDK

安装：

```bash
npm install @cloudflare/speedtest
```

建议封装成独立适配器，不直接在页面中调用 SDK。

需要保留：

- SDK 原始结果。
- SDK 版本。
- 测试开始和结束时间。
- 测试配置。
- 测量过程中的结果变化。
- 测试失败信息。

具体 API 以实际安装版本的官方文档为准。

## 11.2 数据存储

第一期不需要建设数据库服务。

使用 IndexedDB 保存：

- 实验记录。
- 测量记录。
- 观测记录。
- 实验配置。
- 实验环境信息。

同时提供 JSON / CSV 导出。

---

# 十二、项目目录结构

建议采用 Monorepo 组织方式。

```text
browser-network-measurement-lab/
│
├── apps/
│   ├── web/                         # 实验平台前端
│   │   └── src/
│   │       ├── pages/
│   │       │   ├── dashboard/
│   │       │   ├── comparison/
│   │       │   ├── experiment/
│   │       │   └── reports/
│   │       │
│   │       ├── components/
│   │       │   ├── MetricCard/
│   │       │   ├── RealtimeChart/
│   │       │   ├── MethodPanel/
│   │       │   └── ExperimentControls/
│   │       │
│   │       ├── hooks/
│   │       └── stores/
│   │
│   └── server/                      # 测速服务端
│       └── src/
│           ├── routes/
│           ├── controllers/
│           └── services/
│
├── packages/
│   ├── measurement-core/            # 测量引擎抽象
│   ├── active-measurement/           # 主动测速
│   ├── passive-measurement/          # 被动监控
│   ├── native-network-api/            # 浏览器原生 API
│   ├── cloudflare-adapter/           # Cloudflare 适配
│   ├── measurement-model/            # 统一数据模型
│   ├── experiment-engine/             # 实验调度
│   └── data-analysis/                # 数据分析
│
├── docs/
│   ├── architecture.md
│   ├── measurement-methods.md
│   ├── experiment-design.md
│   └── metrics-definition.md
│
├── package.json
└── README.md
```

---

# 十三、开发阶段规划

建议分四个阶段实施。

## Phase 1：基础测量能力

**目标：建立完整的测量能力和统一数据模型。**

实现：

- HTTP 下载测速。
- HTTP 上传测速。
- HTTP RTT 测量。
- Resource Timing 监控。
- Fetch / XHR 监控。
- 上传过程监控。
- Network Information API。
- Navigator Online / Offline。
- Cloudflare Speed Test。
- 基础数据展示。

交付结果：

能够在一个页面中启动和观察所有测量方法。

## Phase 2：实验对比能力

**目标：支持多种方法之间的横向对比。**

实现：

- 实验创建和配置。
- 独立执行、顺序执行和并行执行。
- 多方法结果对比。
- 统一时间序列图。
- 实验数据持久化。
- JSON / CSV 导出。
- 实验历史记录。

交付结果：

可以重复执行实验，并比较不同测量方法的结果。

## Phase 3：弱网模拟与业务场景

**目标：研究不同网络环境下的测量表现。**

实现：

- 带宽限制。
- 延迟和抖动模拟。
- 丢包模拟。
- 网络中断和恢复。
- WebM 视频上传模拟。
- 上传停滞检测。
- 不同弱网环境下的方法对比。

交付结果：

能够在可控网络环境下验证各方法的弱网识别能力。

## Phase 4：深度分析

**目标：形成技术选型依据。**

实现：

- 不同浏览器对比。
- 不同操作系统对比。
- 测量准确性分析。
- 弱网识别灵敏度分析。
- 检测延迟分析。
- 测量资源开销分析。
- 自动生成实验报告。

交付结果：

形成完整的测量方法研究报告，为实际业务系统的网络监控方案提供依据。

---

# 十四、第一期 MVP 范围

第一期不追求复杂的实验管理和自动分析，优先打通完整实验闭环。

## 14.1 测量能力

- HTTP 下载测速。
- HTTP 上传测速。
- HTTP RTT 测量。
- Resource Timing 监控。
- Fetch / XHR 请求监控。
- 视频上传监控。
- Network Information API。
- Navigator Online / Offline。
- Cloudflare Speed Test。

## 14.2 平台能力

- 统一实验控制台。
- 多方法启动和停止。
- 实时测量结果展示。
- 不同方法结果对比。
- 时间序列图表。
- 实验数据本地持久化。
- JSON / CSV 导出。

## 14.3 服务端能力

- 下载测试接口。
- 上传测试接口。
- RTT 测试接口。
- 健康检查接口。

第一期暂不实现：

- 多用户和权限管理。
- 云端实验数据存储。
- 分布式测速服务器。
- 自动化弱网环境模拟。
- 复杂的统计分析系统。
- 多第三方测速 SDK 集成。

---

# 十五、关键设计约束

## 15.1 测速方法之间可能相互干扰

多个主动测速任务同时运行时，会竞争网络带宽。

因此必须支持：

- 独立执行。
- 顺序执行。
- 并行执行。

并记录每次实验的执行策略。

## 15.2 测速服务器和网络路径必须可追踪

不同服务器的测速结果不能直接等同。

每条测量记录应尽量包含：

- 测速服务器。
- 服务器域名。
- 测量方法。
- 测量参数。
- 时间戳。
- 浏览器信息。

## 15.3 被动监控需要真实业务流量

需要提供内置业务模拟器：

- 图片加载。
- 文件下载。
- 文件上传。
- 视频 Blob 上传。
- API 请求。

否则无法充分验证被动监控的实际效果。

## 15.4 保留完整原始数据

不要只保存最终测速结果。

应尽可能保留：

- 每个采样点的时间戳。
- 传输字节数。
- 实际耗时。
- 计算得到的吞吐量。
- 请求状态。
- 失败原因。
- 测量配置。

## 15.5 明确区分不同数据的含义

以下数据不能简单等同：

- 浏览器估算带宽。
- 主动测速得到的吞吐量。
- 真实业务请求的传输速度。
- HTTP 请求总耗时。
- 网络 RTT。

可视化和实验报告必须保留数据来源和测量语义，避免错误比较。

---

# 十六、项目最终交付目标

项目最终应该具备以下能力：

1. 可以同时观察浏览器原生网络信息、主动测速、被动监控和第三方测速。
2. 可以在同一网络环境下比较不同方法的测量结果。
3. 可以通过可控网络条件验证不同方法的弱网识别能力。
4. 可以观察网络变化时不同方法的响应速度。
5. 可以研究测量方法对正常业务流量的影响。
6. 可以保存和导出完整实验数据。
7. 可以通过重复实验形成相对可靠的技术结论。

**核心设计原则：测量方法与实验场景解耦。**

测量方法负责采集数据，实验场景负责定义测试条件，实验引擎负责组织执行，分析模块负责比较结果。

未来增加新的测速 SDK、浏览器 API 或业务观测方式时，都不应该影响现有实验框架。

项目最终的价值不是实现一个普通的网速测试工具，而是建立一套可重复、可对比、可分析的浏览器网络测量实验体系，为真实 Web 业务的网络质量监控和弱网预警提供技术选型依据。