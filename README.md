# timeTracker

手机优先的个人分类计时器。原生 HTML、CSS、JavaScript，无需构建。

## 功能

- 点击类别开始计时；再次点击结束；切换类别会自动结束上一次计时。
- 自定义类别、补记时间、按日浏览、时间分布、删除记录。
- 通过 localStorage 保存记录和活跃计时状态。跨午夜按本地日期分段统计。手动记录允许重叠，统计按时长累加。

## 预览与部署

本地打开 index.html，或运行 python3 -m http.server 8000。

GitHub Pages: Settings → Pages → Deploy from a branch → main → / (root)。私有仓库能否启用取决于 GitHub 套餐。

## 后续计划

GitHub Pages → 受身份验证保护的 Cloudflare Worker → Notion Database。

目前是本地原型，尚未连接云数据库。持久化集中在 storage 适配器中，后续可接入 Worker API。Notion Token 应仅保存于 Worker Secrets，不放入前端代码。iPhone 快捷指令也可调用同一接口。
