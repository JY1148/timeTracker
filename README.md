# Daily Counter (timeTracker)

手机优先的个人分类计数器。[打开网页](https://jy1148.github.io/timeTracker/) · [旧计时器](https://jy1148.github.io/timeTracker/timer.html)。

## 功能

- 每个类别一个 +1 按钮，按本地日历日期统计次数及明细。
- 自定义类别、查看历史、撤销已完成记录。
- 云端模式每次点击向 Notion 追加一条独立时间事件；网页即时显示待同步计数，串行发送，失败时保留队列并可重试。
- 旧计时记录和类别不转换、不删除；旧页面仍使用原计时功能。本地计数使用独立存储，不自动上传。

## Notion Schema

共用既有数据库和类别。Type = Category、Session（历史计时）或 Count（单次加一）。Count 事件：Name（类别名），Record ID（独立请求 ID），Category ID，Start（时间戳），Count（数字 1）。计数查询按日期范围分页，仅返回分类与当天 Count 事件。

## Cloudflare Worker

Git deployment: Root directory /, build command 留空, deploy command `npx wrangler deploy`。根目录 wrangler.toml 指向 worker/worker.mjs。Worker 名为 timetracker。版本检查：`https://timetracker.yanjinzhou0624.workers.dev/` 应返回 `{"service":"Time Tracker API","version":3}`。

生产运行时变量：NOTION_TOKEN、APP_TOKEN（Secrets）；NOTION_DATA_SOURCE_ID（Variable 或 Secret）。SHORTCUT_TOKEN 为独立可选 Secret。所有 Token 不进入公开代码或构建日志。Notion integration 仅授权 Time Tracker 数据库，具有读取、插入、更新能力。网页右上角连接 Worker URL 和 APP_TOKEN；Token 只保留在当前页面内存中。

## iPhone 快捷指令：一键 +1

1. 在 Mac 的仓库目录运行 `openssl rand -hex 32` 生成独立密钥，将其保存于密码管理器。执行 `npx wrangler secret put SHORTCUT_TOKEN --name timetracker`，按提示输入该密钥。
2. iPhone 快捷指令创建一个新指令。添加“获取 URL 内容”（Get Contents of URL），URL:
   `https://timetracker.yanjinzhou0624.workers.dev/api/shortcut/count`
3. Method: POST。Headers: Authorization = Bearer <SHORTCUT_TOKEN>；Content-Type = application/json。
4. Request Body: JSON；键 categoryId (Text)，值 work（也可以用网页底部“iPhone 快捷指令”提供的实际类别 ID）。默认 ID: work, learn, exercise, family, rest, other。
5. 可选：每次运行生成独立 UUID，作为 JSON 的 id；同一次网络重试应复用该 ID。返回 JSON 的 ok 为 true 表示成功，可据此显示通知。添加到主屏幕。不要分享含密钥的快捷指令。SHORTCUT_TOKEN 仅授权新增计数，不允许读取或删除数据。

## 测试

`node worker/worker.test.mjs`（历史接口），`node worker/counter.test.mjs`（计数、身份验证、去重、历史过滤和快捷指令）。

Notion 没有跨请求唯一约束，重复 ID 顺序重试会去重，但严格同时重试仍可能创建重复行；此时会报告冲突。不同点击使用不同记录 ID，不竞争同一个计数值。云端同步仍受 Notion API 速率限制；待同步事件持久化到当前浏览器并支持重试。生产端到端验证需要实际部署后的个人 APP_TOKEN，Token 不提交仓库。
