# PiCJOY

PiCJOY 是一个面向建筑设计效果表达的 AI 图像生成工具：上传 SketchUp 截图，可生成建筑效果图，也可以结合氛围参考图或立面参考图进行定向生成。

项目目前包含：

- 微信小程序客户端
- Express Web/API 服务
- 腾讯云 CloudBase 云托管、云存储与任务记录
- 视觉模型提示词分析
- 通义万相图像生成

## 功能

- SU 模型截图效果图生成
- 氛围参考图匹配
- 建筑立面风格迁移
- 1K/2K 与不同万相模型选择
- 微信小程序任务轮询、历史记录和图片保存
- Web 页面同步生成入口

## 项目结构

```text
server.mjs             服务入口
src/routes/            Web、同步 API、异步任务和云托管路由
src/services/          视觉分析、提示词构建和万相生图
src/tasks/             异步任务执行与存储
src/lib/               图片、CloudBase 和错误处理工具
static/                Web 页面
miniprogram/           微信小程序
cloudfunctions/        微信云函数
```

## 本地运行

要求 Node.js 20 或更高版本。

```powershell
npm ci
Copy-Item apikey.env.example apikey.env
```

在 `apikey.env` 中填写自己的模型 API Key，然后启动：

```powershell
npm start
```

默认访问地址为 `http://127.0.0.1:8765`，健康检查为 `/healthz`。

## 微信小程序配置

真实的微信与腾讯云配置不会提交到 Git。首次配置时复制示例文件：

```powershell
Copy-Item project.config.example.json project.config.json
Copy-Item cloudbaserc.example.json cloudbaserc.json
Copy-Item miniprogram/config.example.js miniprogram/config.js
```

随后填写微信小程序 AppID、CloudBase 环境 ID、云托管服务名和访问域名。

## 生成接口鉴权

- 微信小程序只通过 `wx.cloud.callContainer` 调用 `/api/cloud/*`，服务端会强制校验 CloudBase 注入的 OpenID 和 AppID；`X-WX-SOURCE` 存在时也会校验其调用来源。
- 云托管环境变量必须配置 `WECHAT_APPIDS`；多个允许的小程序 AppID 使用英文逗号分隔。
- 如需额外限制调用环境，可配置 `WECHAT_ENV_IDS`（多个环境 ID 使用英文逗号分隔）。不要用 `TCB_ENV` 代替此白名单；`TCB_ENV` 仅用于服务端 CloudBase SDK 的资源环境。
- 云托管中不要配置 `ALLOW_PUBLIC_CLOUD_API=1`。仅供小程序使用时，应在服务设置中关闭公网访问。
- `/api/analyze`、`/api/facade-transfer` 和 `/api/tasks` 仅供本地开发或可信服务端调用。生产环境如确需调用，配置至少 32 位随机 `GENERATION_API_TOKEN`，并发送 `Authorization: Bearer <token>`。
- `GENERATION_API_TOKEN` 绝不能写入 Web 页面或小程序源码。

## 安全说明

- 不要提交 `apikey.env`、`.env`、私钥或腾讯云访问密钥。
- 模型 API Key 只能保存在服务端或云托管环境变量中。
- 公网部署前还应启用请求限流及远程图片地址校验。
- 如怀疑密钥曾被提交或泄露，应立即在对应平台吊销并重新生成。

## 部署

后端使用根目录 `Dockerfile` 部署到腾讯云 CloudBase 云托管。小程序代码通过微信开发者工具上传。修改 GitHub 仓库不会自动更新云托管或小程序体验版，除非另行配置持续部署。
