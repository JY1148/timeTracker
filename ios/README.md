# Daily Counter iPhone 试用版

这是原生 SwiftUI App 与 WidgetKit 交互式小组件；需要 iOS 17 或更新版本。免费 Apple Account 可先尝试用 Xcode 安装到自己的 iPhone。此版没有使用 App Groups，因此 App 和小组件分别填写受限的 COUNTER_TOKEN。Notion Token 和 APP_TOKEN 不要填进手机或代码。

## baby steps：第一次安装

1. 在 Mac 安装最新兼容系统的 Xcode，打开一次，同意许可并安装所需组件。在 Xcode > Settings > Accounts 添加你的 Apple Account。
2. 打开 Terminal，确认已安装 Homebrew：`brew --version`。如已安装，执行 `brew install xcodegen`。XcodeGen 根据仓库内的 `ios/project.yml` 生成 Xcode 工程；只需安装一次。
3. 在 GitHub 下载本仓库的 ZIP，解压，在 Terminal 进入仓库的 `ios` 目录，运行 `xcodegen generate`。双击生成的 `DailyCounter.xcodeproj`。
4. Xcode 左侧选择项目 DailyCounter，再依次选 **DailyCounter** 和 **CounterWidget** 两个 Target。在每个 Target 的 **Signing & Capabilities** 里启用 Automatically manage signing，并选自己的 **Personal Team**。若 Bundle Identifier 与别人的冲突，在两个 Target 分别改为你自己的唯一标识，第二个以 `.widget` 结尾。
5. 用数据线连接并解锁 iPhone，按提示在手机上信任电脑；如有提示，在手机 **设置 > 隐私与安全性 > 开发者模式** 打开开发者模式并重启。Xcode 顶部运行目标选择你的 iPhone，Scheme 选择 DailyCounter，点运行三角形。第一次签名和准备手机可能需要几分钟。
6. 在 Cloudflare 的 timetracker Worker 设置中确认 **COUNTER_TOKEN** 已作为 Secret 配置（与 APP_TOKEN 不同，至少 32 个字符），并部署此仓库新版 Worker。不要把值贴进 GitHub、聊天或截图。首次打开 App，在“设置”填写这个 COUNTER_TOKEN，点保存；刷新应显示现有类别。若显示 404，通常是 Worker 尚未部署新版；若显示 503，通常是 Secret 尚未配置。
7. 在 iPhone 主屏幕长按空白处，点 **添加小组件**，搜索 **Daily Counter**，添加大号小组件。长按它，点 **编辑小组件**：在 COUNTER_TOKEN 中再次输入同一受限密钥，在“类别 ID”中填五个 ID（默认 `work,learn,exercise,family,rest`）。这五项是示例；你在网页新增的类别需要填实际 ID。返回主屏幕，点某一行的加号，检查 App 或网页里今天的数字是否加一。

每次点小组件只新增一条记录；一天点两次就是两次。App 内的 +5 与 +10 各写入一条对应增量的记录。小组件数字由系统按时间线刷新，点击后会主动请求刷新，但跨设备变化不保证立刻显示。

## 当前限制

- 小组件配置界面会显示填写的受限密钥；请只在自己的手机使用，不共享小组件配置或含密钥截图。此密钥仅能读取最多两天的计数窗口与类别、添加计数，无法删除或修改数据。若密钥泄露，在 Cloudflare 轮换 COUNTER_TOKEN。
- 本版按手机当地时区统计“今天”。五个类别 ID 在小组件内编辑；由于免费签名方案不采用 App Groups，App 中选择的排序尚不会自动同步到小组件。
- 类别的新增、修改、月历和年历仍需后续版本开发。现有网页保持原状。
- 免费 Personal Team 安装需要定期用 Xcode 重新签名；签名支持情况以你实际的 Xcode 和设备为准。TestFlight 与 App Store 分发需要 Apple Developer Program 会员。
