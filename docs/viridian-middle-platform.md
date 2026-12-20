# Viridian 新增功能与中台对接说明

## 当前可以做什么

本地登录后，打开侧边栏「常规」。以下三项都由 Go 后端调用本地 Mock 中台。注册、登录、会话仍由本项目管理。普通用户和管理员在这三页都只查看自己的数据。

| 入口 | 使用方式 | 数据来源与边界 |
| --- | --- | --- |
| [上传密钥](http://localhost:5173/uploaded-keys) | 输入名称和自有 API 密钥，上传后查看尾号、启停或删除 | 后端先加密，Mock 按用户保存密文。页面不能取回原文。启停只更新记录，删除不会撤销供应商的密钥 |
| [渠道调用日志](http://localhost:5173/channel-call-logs) | 搜索渠道、模型、请求 ID，按状态筛选，查看时间和延迟 | Mock 按用户生成 60 条调用记录，与本地任务日志独立 |
| [账单](http://localhost:5173/billing-statements) | 按开始和结束日期筛选，用请求 ID 核对调用明细 | Mock 根据同一批调用生成账单。合计覆盖筛选后的所有页，日期按浏览器本地日历计算，含首尾两天 |

**当前仅适合使用虚拟密钥联调。** 即使没有上传密钥，也会显示日志和账单。Mock 以进程启动时间为基准，每条记录间隔 3 小时，重启后时间会变化。成功调用模拟计价 1～9 美分，失败记 0。没有调用供应商验证密钥、按密钥归集用量、实际扣费或同步钱包余额。

原「API 密钥」页（`/keys`）创建本地平台令牌，创建事件仅发送脱敏信息到 `/events/api-key-created`。要托管用户已有的密钥，请使用「上传密钥」。两套记录独立管理。

## 本地启动与核验

以下命令适用于已安装项目所需 Go、Bun 和前端依赖的 Windows 环境。每个终端从仓库根目录开始。已有服务运行时直接访问页面，避免重复启动。沿用原有数据库配置和工作目录，空目录会产生独立的 SQLite 库。

1. 在第一个 PowerShell 终端启动 Mock。

   ```powershell
   . .\keymock\local-env.ps1
   go run ./keymock/cmd
   ```

2. 在第二个终端加载相同配置，按现有方式启动 Go 后端。下面示例使用本次本地验收库，要求已有前端构建产物和对应数据库。

   ```powershell
   . .\keymock\local-env.ps1
   $env:HOST = '127.0.0.1'
   $dir = Join-Path $env:TEMP 'viridian-ui'
   if (!(Test-Path "$dir/one-api.db")) { throw '请确认现有 SQLite 数据库目录' }
   go build -o "$dir/viridian-local.exe" .
   if ($LASTEXITCODE -ne 0) { throw '后端构建失败' }
   Set-Location $dir
   .\viridian-local.exe
   ```

3. 第三个终端执行 `cd web` 和 `bun run dev --host 127.0.0.1 --port 5173`。前端将 `/api` 转给本地 3000 端口。直接访问 3000 使用 Go 编译时嵌入的页面，更新该版本时先在 web 目录执行 `bun run build`，再重新编译并启动 Go 服务。

脚本设置 `API_KEY_MOCK_PORT=19091`，并通过当前 Windows 账户的 DPAPI 在 `%LOCALAPPDATA%\Viridian\Mock` 保存服务凭据和加密主密钥。不要提交、打印或随意重置这些值。Mock 从仓库根目录启动时，密钥保存在 `keymock/data/<用户ID>.keys.json`。仅密钥原文加密，名称、尾号等元数据可读。切换本地用户库时也要隔离 Mock 数据目录，避免复用相同数字 ID。

## 现有接口契约

浏览器只调用本站接口。后端经过 `UserAuth` 后从登录上下文取用户 ID，不采信浏览器传入的用户标识。后端访问 `http://127.0.0.1:19091` 时自行设置 `Authorization: Bearer <服务凭据>` 和 `X-Mock-User: <本地用户ID>`。Mock 拒绝带 Origin 的直接浏览器请求。服务凭据和主密钥不得进入前端。

| 方法 | 浏览器 → 本站 | 本站 → Mock | 请求与成功响应 |
| --- | --- | --- | --- |
| POST | `/api/uploaded-keys` | `/api/v1/keys` | 浏览器提交 `{"name":"联调","key":"fake-test-value-123456"}`。后端发送密钥元数据及 `ciphertext`，返回单条元数据 |
| GET | `/api/uploaded-keys` | `/api/v1/keys` | 返回密钥元数据数组 |
| PATCH | `/api/uploaded-keys/{id}` | `/api/v1/keys/{id}` | 浏览器提交 `{"enabled":false}`，Mock 接收 JSON 布尔值 `false`，返回更新后的列表 |
| DELETE | `/api/uploaded-keys/{id}` | `/api/v1/keys/{id}` | 删除当前用户的记录，返回剩余列表 |
| GET | `/api/channel/call-logs` | `/channel-call-logs` | 返回当前用户的调用数组，注意 Mock 路径没有 `/api/v1` 前缀 |
| GET | `/api/billing-statements` | `/api/v1/bills` | 返回当前用户的账单数组 |

Mock 成功时返回 HTTP 200 和原始 JSON 对象或数组，本站用 `success`、`message`、`data` 包装。无记录时返回空数组。时间字段 `created_at` 均为 Unix 秒。示例为同一次调用在两个 Mock 接口中的记录。

```json
{
  "request_id": "mock-1-0060", "created_at": 1797771600,
  "channel": "Anthropic West", "model": "claude-sonnet-4",
  "status": 200, "latency_ms": 110
}
```

```json
{
  "request_id": "mock-1-0060", "created_at": 1797771600,
  "channel": "Anthropic West", "model": "claude-sonnet-4",
  "amount_cents": 1
}
```

密钥元数据包含 `id`、`name`、`masked_key`、`enabled`、`created_at`。名称为 1～40 个字符，不得包含完整密钥。密钥为 12～4096 个可见 ASCII 字符，不含空格。后端用 AES-256-GCM 加密并绑定用户和记录 ID，列表只显示后四位。相同用户重复上传相同密钥返回 409，非法输入返回 400，修改或删除不存在或他人的记录返回 404。Mock 每用户最多 500 条，超限返回 422，当前本站将该错误和一般上游故障映射为 502。

## 正式中台接入计划

**不能只替换域名。** 当前客户端仅允许回环端口，超时 750 毫秒，响应上限 256 KiB，只接受 200 成功响应。密钥 ID 限定为 32 位小写十六进制，上传回执必须匹配本地生成的 ID。日志和账单还校验 `mock-<用户ID>-` 前缀。这些均为 Mock 约定。

### 1. 双方先确认的数据和责任

| 对接项 | 正式中台需提供或确认 | 本站改造 |
| --- | --- | --- |
| 环境与身份 | 测试及生产地址、服务认证方式、租户和用户唯一标识、凭据轮换方式 | 保留本地登录，服务端维护本地用户与中台主体的稳定映射。每次请求带可信主体，中台逐条校验资源归属，禁止仅凭请求 ID 前缀授权 |
| 密钥托管 | 支持的供应商、密钥导入协议、密钥 ID、重复与幂等规则、启停和删除生效时间 | 按协议适配上传和回执。若需要供应商字段则扩展表单。采用中台认可的加密导入或密钥托管服务，不向中台复制 Mock 主密钥。列表仅接收白名单元数据 |
| 渠道调用 | 真实请求 ID、所属用户、密钥 ID、渠道、模型、调用时间、状态、延迟及查询条件 | 替换模拟 ID 检查，保留归属及字段校验。约定密钥停用后是否拒绝新请求、历史日志如何留存 |
| 账单 | 账单行 ID、关联请求 ID、计价精度、币种、时区、失败计费规则、退款和延迟入账规则 | 以中台结算结果为准。当前只支持非负整数美分，支持多币种、负调整或更高精度前需更新数据结构、展示及汇总 |
| 分页和故障 | 分页方式、最大页大小、排序、筛选边界、全量合计、限流和错误码 | 现为全量拉取后前端筛选分页。正式版将查询条件传给中台，分别取当前页、总条数和同条件合计，防止只合计当前页 |

### 2. 实施顺序

1. 在 Go 后端抽出密钥、日志和账单客户端接口，保留 Mock 实现，新增正式实现。建议新增 `MIDDLE_PLATFORM_MODE` 和 `MIDDLE_PLATFORM_BASE_URL`，这两个配置当前尚未实现。仅允许后端配置可信 HTTPS 地址，服务凭据通过密钥管理服务注入。
2. 优先保持浏览器接口稳定，在客户端层转换路径、鉴权、ID、时间、金额、成功状态和错误结构。对上传请求关闭正文日志与链路采样，浏览器到后端也使用 HTTPS。写入超时先按幂等标识查结果，避免重复创建。
3. 先联调密钥托管，再用中台测试环境发起可追踪的真实测试调用，按同一用户、密钥 ID 和请求 ID 核对日志与账单。明确由哪个系统发起调用，当前页面本身不会发起模型请求。
4. 测试环境验收后分批切换。生产故障时明确提示不可用，禁止自动回退到模拟账单。保留上一版正式配置用于回滚，不将本地测试密钥自动迁移到生产。

### 3. 上线验收清单

- [ ] A 上传虚拟密钥后刷新仍可见，响应、应用日志和追踪中无原文。重复提交不会产生第二条记录。
- [ ] B 和管理员在个人页面看不到 A 的密钥、日志与账单。伪造用户参数、跨用户启停或删除均无效。
- [ ] 成功和失败调用都可通过请求 ID 追踪，金额符合中台计价规则。禁用、删除后验证真实调用权限及历史记录留存。
- [ ] 对照中台核对跨日、空结果、多页、退款及延迟入账，确保汇总覆盖同一筛选条件下的全部记录。
- [ ] 验证认证失效、超时、限流、重复提交、异常响应及回滚，确保不会展示其他用户的数据或把故障显示成零消费。

## 代码和回归测试

- [路由与鉴权](../router/channel-router.go)、[密钥和账单控制器](../controller/uploaded_keys.go)、[日志控制器](../controller/channel_call_logs.go)
- [Mock 密钥与账单](../keymock/users.go)、[日志生成和校验](../keymock/calls.go)、[地址与超时](../keymock/event.go)
- [密钥与账单前端](../web/src/features/middle-platform/)、[日志前端](../web/src/features/channel-call-logs/)

仓库根目录执行以下命令。前端测试已在 Node.js 24 下验证。自动测试使用临时目录和虚拟密钥，覆盖 Mock 契约，正式中台上线仍需完成上方联调清单。

```powershell
go test ./controller ./router ./keymock -run 'Test(PersonalMock|ChannelCallLogs|LocalKeyMock|Reject)' -count=3
cd web
node node_modules/vitest/vitest.mjs run src/features/middle-platform src/features/channel-call-logs
```
