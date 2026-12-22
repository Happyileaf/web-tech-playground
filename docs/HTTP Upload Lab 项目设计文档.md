# HTTP Upload Lab 项目设计文档

## 1. 项目定位

**项目名称：** HTTP Upload Lab

**项目目标：** 搭建一个可控的 HTTP 文件上传实验环境，通过模拟正常上传、弱网、网络中断、服务端提前响应等场景，观察浏览器、网络接入层、应用服务器在整个上传链路中的实际行为。

本项目不以实现完整的文件上传业务为目标，而是以实验、验证和观测为核心。

## 2. 核心验证目标

项目需要重点验证以下问题：

1. 文件完整上传后，服务端返回 HTTP 400 时，各个环节的表现是什么？
2. 文件上传过程中网络中断，服务端是否可能返回 HTTP 400？
3. 文件尚未完整上传时，Nginx 或 API 网关是否可以提前返回 HTTP 400？
4. 浏览器上传进度达到 100%，是否意味着服务端已经完整接收文件？
5. TCP 已经接收数据，但应用服务器尚未读取完整请求体时，会发生什么？
6. 服务端完整接收请求体，但 multipart 解析失败时，会发生什么？
7. 如何通过浏览器日志、Nginx 日志、应用服务器日志判断失败发生在哪个环节？

## 3. 整体架构

```text
                    HTTP Upload Lab
                           |
             +-------------+-------------+
             |                           |
        Browser Client               Test Control
             |                           |
             |                     控制实验场景
             |                           |
             v                           |
         Network Layer <-----------------+
             |
             v
        Nginx / Reverse Proxy
             |
             v
        Upload Server
             |
             +--------------------+
             |                    |
        Request Parser       Business Handler
             |                    |
             +--------------------+
                      |
                  Event Logs
                      |
                      v
                Experiment UI
```

### 核心组件

| 组件 | 职责 |
|---|---|
| Browser Client | 发起文件上传，记录上传进度和请求结果 |
| Test Control | 配置实验场景和异常行为 |
| Network Layer | 模拟网络延迟、限速、断网等情况 |
| Nginx | 模拟真实请求接入和反向代理 |
| Upload Server | 接收请求、解析文件、执行业务处理 |
| Event Logs | 记录各阶段的事件和数据 |
| Experiment UI | 展示实验过程和结果 |

## 4. 核心功能设计

### 4.1 文件上传客户端

提供一个简单的上传页面。

支持：

- 选择本地文件。
- 配置请求地址。
- 发起 POST 上传。
- 使用 FormData 传递文件。
- 展示实时上传进度。
- 展示请求耗时。
- 展示 HTTP 状态码。
- 展示响应内容。
- 区分 HTTP 错误和网络异常。

上传进度至少记录：

```typescript
interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
  timestamp: number;
}
```

需要同时记录以下时间节点：

- 请求开始时间。
- 上传进度达到 100% 的时间。
- 收到 HTTP 响应的时间。
- 请求异常或结束的时间。

**注意：** 上传进度和服务端接收进度必须作为两个独立指标展示。

### 4.2 服务端接收观测

服务端需要记录请求处理过程中的关键事件。

建议定义统一的实验日志结构：

```typescript
interface UploadEvent {
  experimentId: string;
  requestId: string;
  timestamp: number;

  layer: 'proxy' | 'server' | 'business';

  event:
    | 'request_received'
    | 'body_read_started'
    | 'body_read_progress'
    | 'body_read_completed'
    | 'body_read_failed'
    | 'multipart_parsed'
    | 'multipart_parse_failed'
    | 'business_started'
    | 'business_completed'
    | 'response_sent';

  receivedBytes?: number;
  expectedBytes?: number;

  statusCode?: number;
  error?: string;
}
```

核心观测指标：

- 请求头接收时间。
- 请求体读取开始时间。
- 实际读取的请求体字节数。
- Content-Length。
- 请求体读取是否完整。
- multipart 是否解析成功。
- 业务处理是否开始。
- 最终 HTTP 状态码。
- 响应发送时间。

注意：请求体读取进度应基于服务端实际读取的字节数，而不是浏览器上报的进度。

### 4.3 反向代理

使用 Nginx 作为实验环境的反向代理。

重点验证：

- 请求体完整缓冲。
- 请求体边接收边转发。
- 请求体大小限制。
- 客户端请求体读取超时。
- 上游请求超时。
- 客户端连接中断。
- 上游服务提前返回响应。

提供两组配置：

**配置 A：开启请求体缓冲**

```nginx
location /upload {
    client_max_body_size 50m;
    proxy_request_buffering on;
    proxy_pass http://upload-server;
}
```

**配置 B：关闭请求体缓冲**

```nginx
location /upload {
    client_max_body_size 50m;
    proxy_request_buffering off;
    proxy_pass http://upload-server;
}
```

两种模式下分别观察 Nginx 和应用服务器的请求接收情况。

Nginx 日志至少记录：

```nginx
log_format upload_lab
    '$request_id '
    'status=$status '
    'request_length=$request_length '
    'request_time=$request_time '
    'request_completion=$request_completion '
    'request_body_file=$request_body_file '
    'upstream_status=$upstream_status '
    'upstream_response_time=$upstream_response_time';

access_log /var/log/nginx/upload_lab.log upload_lab;
```

### 4.4 服务端异常注入

提供可控的服务端行为，用于验证不同处理阶段的响应。

核心实验能力：

| 实验行为 | 实现方式 |
|---|---|
| 正常接收文件 | 完整读取请求体 |
| 完整接收后返回 400 | 读取并解析文件后主动返回 400 |
| 接收部分请求体后返回 400 | 读取指定字节数后主动返回 400 |
| 接收请求头后立即返回 400 | 不读取请求体，直接响应 |
| 接收部分请求体后关闭连接 | 读取指定字节数后主动断开连接 |
| 读取请求体超时 | 延迟读取或暂停读取 |
| multipart 解析失败 | 对请求体进行不完整或非法格式测试 |
| 业务处理延迟 | 完整读取后延迟响应 |

所有异常行为都应通过实验配置触发，不要散落在业务代码中。

注意区分：

- 主动返回 HTTP 错误响应。
- 服务端关闭连接。
- 服务端读取超时。
- 反向代理产生错误响应。

这几种行为的实验结果不能混为一谈。

### 4.5 网络环境模拟

使用 Linux Traffic Control（tc/netem）模拟网络环境。

重点支持：

| 网络场景 | 模拟内容 |
|---|---|
| 正常网络 | 无额外限制 |
| 高延迟 | 增加网络延迟 |
| 网络抖动 | 增加随机延迟 |
| 上传限速 | 限制客户端发送速度 |
| 丢包 | 模拟网络丢包 |
| 网络中断 | 在上传过程中断开网络 |
| 恢复网络 | 网络中断后恢复连接 |

网络模拟主要用于制造真实传输异常。

网络限速、延迟和丢包应能够独立配置，便于观察不同因素的影响。

注意：网络模拟应尽量作用于独立实验环境，避免影响宿主机其他网络流量。

## 5. 实验场景

项目第一阶段只实现以下核心实验。

| 编号 | 实验场景 | 预期观察重点 |
|---|---|---|
| E01 | 正常上传 10MB 文件 | 完整上传链路 |
| E02 | 完整上传后返回 400 | 业务错误与传输完整性的关系 |
| E03 | 请求头接收后立即返回 400 | 服务端是否可以不读取请求体就响应 |
| E04 | 上传过程中返回 400 | 浏览器是否收到响应，实际接收了多少数据 |
| E05 | 上传过程中网络断开 | 浏览器、Nginx、应用服务器的表现 |
| E06 | 上传过程中限速并超时 | 不同超时配置的影响 |
| E07 | Nginx 请求体缓冲开启与关闭 | 代理层与应用层接收进度的区别 |
| E08 | 完整接收后 multipart 解析失败 | 传输完整与请求解析成功的区别 |
| E09 | 请求体超过 Nginx 限制 | 接入层提前拒绝请求 |
| E10 | 应用服务器暂停读取请求体 | TCP 接收、应用读取和客户端发送进度之间的关系 |

每个实验需要记录：

- 实验配置。
- 文件大小。
- 浏览器上传进度。
- Nginx 实际接收情况。
- 应用服务器实际读取字节数。
- multipart 解析结果。
- 最终响应状态。
- 各阶段耗时。
- 错误信息。

## 6. 实验结果展示

提供一个简单的实验控制台。

### 6.1 上传过程时间线

以统一的 Experiment ID 关联浏览器、Nginx 和应用服务器的事件。

例如：

```text
10:00:00.000  浏览器开始上传
10:00:00.100  Nginx 收到请求头
10:00:00.200  应用服务器开始读取请求体
10:00:01.000  浏览器上传进度 30%
10:00:01.500  应用服务器已读取 3MB
10:00:02.000  网络连接中断
10:00:02.100  Nginx 检测到请求体不完整
10:00:02.200  浏览器收到错误响应或网络异常
```

以上仅为展示格式，实际时间和事件顺序以实验采集结果为准。

### 6.2 多层数据对比

重点并排展示：

| 指标 | 浏览器 | Nginx | 应用服务器 |
|---|---|---|---|
| 请求开始 | 是 | 是 | 是 |
| 已发送/接收字节数 | 已发送 | 已接收 | 已读取 |
| 请求体是否完整 | 无法直接确认 | 可判断 | 可判断 |
| 请求体解析结果 | 不适用 | 不适用 | 可判断 |
| HTTP 状态码 | 最终响应 | 代理响应 | 应用响应 |
| 错误信息 | 网络/HTTP 错误 | 代理错误 | 应用错误 |

特别注意：三层的字节数统计口径不同，不应直接假设数值完全相等。应明确区分 HTTP 请求体、完整 HTTP 请求以及应用实际读取的字节数。

### 6.3 实验结论

每次实验结束后，自动汇总：

- 浏览器最终表现。
- Nginx 是否完整接收。
- 应用服务器是否完整读取。
- multipart 是否解析成功。
- 400 的实际产生层级（能够确认时）。
- 是否存在提前响应。
- 是否存在连接中断。

## 7. 技术选型

第一阶段建议采用简单、容易控制的技术栈。

| 模块 | 技术 |
|---|---|
| 前端 | React + TypeScript |
| HTTP 上传 | XMLHttpRequest + FormData |
| 服务端 | Node.js + TypeScript |
| HTTP 服务 | 原生 HTTP Server |
| 反向代理 | Nginx |
| 网络模拟 | Linux tc/netem |
| 容器环境 | Docker Compose |
| 日志 | JSON 结构化日志 |

选择 XMLHttpRequest 的原因：它提供 `xhr.upload.onprogress`，便于观测浏览器侧上传进度。

服务端优先使用 Node.js 原生 HTTP Server，避免框架自动完成 multipart 解析、请求体缓冲等操作，导致实验过程中无法控制读取时机。

## 8. 项目目录结构

```text
http-upload-lab/
├── README.md
├── docker-compose.yml
│
├── apps/
│   ├── web/                  # 上传实验前端
│   └── server/               # 上传实验服务端
│
├── infra/
│   ├── nginx/
│   │   ├── nginx.conf
│   │   ├── buffered.conf
│   │   └── unbuffered.conf
│   │
│   └── network/
│       └── README.md         # tc/netem 使用说明
│
├── packages/
│   └── shared/               # 实验事件和配置类型
│
├── experiments/
│   ├── E01-normal-upload.md
│   ├── E02-complete-upload-400.md
│   ├── E03-early-400.md
│   ├── E04-partial-upload-400.md
│   ├── E05-network-disconnect.md
│   ├── E06-upload-timeout.md
│   ├── E07-proxy-buffering.md
│   ├── E08-multipart-error.md
│   ├── E09-body-size-limit.md
│   └── E10-server-read-pause.md
│
└── logs/
    └── .gitkeep
```

## 9. 第一阶段实施范围

优先实现能够回答核心问题的最小实验环境。

### 必须实现

1. 浏览器选择文件并通过 FormData 上传。
2. 浏览器实时上传进度及请求结果记录。
3. Node.js 原生 HTTP Server，支持控制请求体读取时机。
4. Nginx 反向代理，支持缓冲开关。
5. 服务端支持完整接收、部分接收、提前返回 400、关闭连接等行为。
6. 支持基本的网络限速和中断模拟。
7. 浏览器、Nginx、服务端三层日志关联。
8. 提供上传过程时间线和实验结果展示。

### 暂不实现

- 用户系统和权限管理。
- 文件管理和文件持久化。
- 分布式存储。
- 大文件分片上传。
- 断点续传。
- 多文件批量上传。
- 完整监控告警系统。
- 复杂的实验报告管理。
- 多种后端语言和服务器框架适配。

## 10. 验收标准

项目完成后，应能够通过实际实验回答：

1. 服务端不读取完整请求体，是否能够返回 400？
2. 网络中断后，浏览器最终表现为 HTTP 错误还是网络异常？
3. Nginx 是否会在请求体不完整时返回 400？
4. 开启和关闭 Nginx 请求体缓冲后，应用服务器的行为有什么区别？
5. 浏览器上传进度 100% 时，Nginx 和应用服务器分别处于什么状态？
6. TCP 已接收的数据与应用实际读取的数据有什么区别？
7. 能否通过日志准确定位 400 是由 Nginx 还是业务应用产生的？

**最终目标：** 形成一个可重复执行、可控制异常、可观察全链路行为的 HTTP 文件上传实验环境，为真实业务中的弱网上传问题提供可验证的技术依据。