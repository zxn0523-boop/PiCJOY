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
- 基于上一版成图输入修改意见，生成可追溯的优化版本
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

## 安全说明

- 不要提交 `apikey.env`、`.env`、私钥或腾讯云访问密钥。
- 模型 API Key 只能保存在服务端或云托管环境变量中。
- 公网部署前应启用用户鉴权、任务归属校验、请求限流及远程图片地址校验。
- 如怀疑密钥曾被提交或泄露，应立即在对应平台吊销并重新生成。

## 部署

后端使用根目录 `Dockerfile` 部署到腾讯云 CloudBase 云托管。小程序代码通过微信开发者工具上传。修改 GitHub 仓库不会自动更新云托管或小程序体验版，除非另行配置持续部署。

## 体验测试埋点

体验版首次打开时要求输入匿名测试编号（如 `T01`）。小程序会将事件暂存在本地，并通过 `callContainer` 批量上报到云托管：

- `tasks`：生成与优化任务、模型、耗时、状态和错误。
- `test_events`：页面访问、选图、提交、评分、优化和保存等测试事件。

两张集合由服务端首次写入时创建，可在 CloudBase「文档型数据库 → 集合管理」中查看和导出。建议将集合权限保持为仅管理端可读写。修改 `miniprogram/config.js` 中的 `TEST_RUN_ID` 可以区分不同轮次的测试；该部署配置文件不会提交到 Git。

埋点接口为 `POST /api/cloud/test-events`，真机环境仅允许经微信 `callContainer` 调用。写入失败时事件会保留在手机本地，并在之后启动或产生新事件时重试。
