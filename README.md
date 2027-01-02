# timeTracker

手机优先的个人分类计时器。原生 HTML、CSS、JavaScript，无需构建。[打开网页](https://jy1148.github.io/timeTracker/)。

## 功能

- 分类计时、补记、日期切换、时间分布和明细。
- 本地模式继续有效；连接云端后，计时（包括进行中的计时）和分类保存在 Notion。
- 可按需导入本浏览器的已完成记录，保留本地副本。
- 同一浏览器存储的历史数据按日期切分，手动记录允许重叠。
- Worker 接受单用户独立访问密钥，Notion Token 只在服务器端。

## 首次连接真实云端

### 1. Notion

数据库已创建。创建 internal integration（在 [Notion Integrations](https://www.notion.so/my-integrations)），启用读取、插入、更新内容能力，仅授权 Time Tracker 数据库。在数据库的 Connections 菜单添加这个 integration。不要公开数据库，不要把 integration token 复制到仓库或网页。

数据库属性固定为 Name (title), Type (select: Category/Session), Record ID (rich text), Category ID (rich text), Color (rich text), Start/End (date), Duration (min) (number)。默认六个分类已经初始化。

### 2. Cloudflare

在 [Cloudflare Dashboard](https://dash.cloudflare.com/) 的 Workers & Pages 创建名为 timetracker 的 Worker。用 [worker.mjs](worker/worker.mjs) 的完整内容替换示例代码，保存并部署（ES module）。

Settings → Variables and Secrets：

| Name | Type | Value |
| --- | --- | --- |
| NOTION_TOKEN | Secret | Notion internal integration token |
| NOTION_DATA_SOURCE_ID | Text | Time Tracker 的 data source ID（不是 database/page ID） |
| APP_TOKEN | Secret | 自己生成的随机访问密钥，至少 32 字符 |
| SHORTCUT_TOKEN | Secret (optional) | 另一个独立随机密钥，仅供快捷指令使用 |

可用本地终端命令 `openssl rand -hex 32` 分别生成两个随机密钥。请将它们保存于密码管理器，不要提交或分享。变量保存后选 Deploy。Worker 使用固定来源 https://jy1148.github.io，认证密钥校验独立于 CORS。打开 Worker 根网址应收到服务状态；未授权访问 /api/state 应返回 401。

Git 部署：Root directory 设为仓库根目录（`/`），Build command 留空，Deploy command 为 `npx wrangler deploy`。根目录 `wrangler.toml` 指向 `worker/worker.mjs`，不包含静态 assets 或凭证。部署完成后，Worker 根网址应返回 `{"service":"Time Tracker API","version":2}`。如果网页提示 APP_TOKEN missing or invalid，请检查 Production 的运行时 Variables and Secrets（而不是 Build Variables）；两个 Token 应使用 Secret 类型。

### 3. 网页

点击右上角「本地模式 · 连接云端」，输入该 Worker 的 HTTPS workers.dev 根网址及 APP_TOKEN。连接后才写入云端，不会自动上传历史。通过「导入本地记录」自主选择上传。网址记在本地，APP_TOKEN 仅保留在当前网页内存中；刷新后需重新输入（可用密码管理器填充）。这种设计避免在共享的 github.io origin 上保存长期凭证。另一台设备连接相同 API 即可同步。

### 4. iPhone 快捷指令（可选）

使用「获取 URL 内容」发送 POST 至 `https://YOUR-WORKER.workers.dev/api/shortcut`。Headers: `Authorization: Bearer YOUR_SHORTCUT_TOKEN`，`Content-Type: application/json`。JSON body 用 `{"op":"start","categoryId":"work"}` 开始工作计时，或 `{"op":"stop"}` 停止。其他分类 ID: learn, exercise, family, rest, other。相同类别已在计时时再次 start 不会额外创建；移动设备不需要 APP_TOKEN。不要分享包含密钥的快捷指令。

## 测试与已知限制

- `node worker/worker.test.mjs` 模拟 Notion API，测试认证、记录写入、重复 ID 重试、跨设备过期状态、删除、快捷指令权限。
- 原型按需查询所有记录，适合个人低频使用；数据扩大后应加日期范围分页和缓存。Notion 无数据库事务，检测过期 active ID 和重复记录，但跨设备恰好同时写入无法完全保证原子性。若检测到多个活动计时，会停止云端同步并提示在 Notion 修复；切换计时若第二次写入失败，旧计时可能已结束。请先刷新再重试。需要强一致性时可采用 Durable Object 串行写入。
- 尚未在真实 Cloudflare/Notion Integration 环境中部署验证。只在成功连接后使用云端模式。
