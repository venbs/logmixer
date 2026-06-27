# LOGMIXER

LOGMIXER 是独立的纯前端 Rotorflight 日志 HUD 编辑和导出工具。视频、`.BBL`
日志、Logo、HUD 预览和视频导出都在浏览器本地完成，不上传到服务器。

生产环境通过主站的 `/hud/` 路径访问。Vite 的 `base` 固定为 `/hud/`，构建产物
因此不能直接部署到站点根路径。

## 技术栈

- React 18
- TypeScript
- Vite 5
- 浏览器端 Canvas、MediaRecorder、WebCodecs/MP4 导出能力
- 静态文件部署；不需要 Node.js 服务、后端或 PM2

## 本地开发

建议使用 Node.js 20 和 npm 10。

```sh
npm install
npm run dev
```

开发服务器默认监听 `http://127.0.0.1:5173`。Vite 会在本地开发时处理
`/hud/` base，入口通常为 `http://127.0.0.1:5173/hud/`。

## 检查和构建

```sh
npm run typecheck
npm run build
npm run preview
```

`npm run build` 会先执行 TypeScript 类型检查，再将静态文件写入 `dist/`。
CI 使用 `npm ci` 按 `package-lock.json` 做可复现安装。

以下内容均为本地生成文件，不应提交：

- `node_modules/`
- `dist/`
- `*.tsbuildinfo`
- 旧 TypeScript 配置可能生成的 `vite.config.js` 和 `vite.config.d.ts`
- `.env*`、日志、编辑器和操作系统文件

## `/hud/` 部署约束

Nginx 需要把 `/hud/` 映射到 `dist/` 中静态文件所在的服务器目录，并保证
`/hud/` 能返回 `index.html`。项目当前没有使用 React Router，不需要额外的
前端路由回退规则。

不要删除 `vite.config.ts` 中的：

```ts
base: "/hud/"
```

## GitHub Actions 部署

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) 在 `main` 分支 push
后执行类型检查和构建，然后通过 SSH/rsync 将 `dist/` 同步到服务器。也可以从
GitHub Actions 页面手动触发。

在 GitHub 仓库中配置：

### Secrets

| 名称 | 用途 |
| --- | --- |
| `DEPLOY_HOST` | SSH 主机名或 IP |
| `DEPLOY_USER` | SSH 用户名 |
| `DEPLOY_SSH_PRIVATE_KEY` | 部署专用 SSH 私钥 |
| `DEPLOY_KNOWN_HOSTS` | 经过管理员核验的服务器 host key |

可通过受信任网络上的 `ssh-keyscan -H -p <端口> <主机>` 生成
`DEPLOY_KNOWN_HOSTS` 候选内容，但应在保存前核对指纹，避免 CI 首次连接时盲目信任。

### Variables

| 名称 | 用途 | 示例格式 |
| --- | --- | --- |
| `DEPLOY_SSH_PORT` | SSH 端口 | `22` |
| `DEPLOY_PATH` | Nginx 当前 `/hud/` 对应的服务器绝对目录 | `/absolute/path/to/hud` |

示例路径只说明格式，不代表真实服务器配置。部署前必须根据 Nginx 配置确认
`DEPLOY_PATH`。该目录应提前创建，并允许部署用户写入。工作流不会使用 `sudo`。

当前工作流使用 `rsync --delete-delay --delay-updates` 直接同步：

- `--delete-delay` 会在传输结束后删除服务器目标目录中已不存在于新构建的文件，
  因此该目录必须只用于 LOGMIXER。
- `--delay-updates` 会延迟替换已传输文件，降低部署中途读到不完整文件的风险。
- 这不是整站原子发布，不能直接切换回上一版本。

如果需要严格原子发布和快速回滚，建议改为：

```text
<部署根目录>/
├── releases/<commit-sha>/
└── current -> releases/<commit-sha>/
```

然后让 Nginx 的 `/hud/` 指向 `current/`。这种方案需要确认真实 Nginx 配置、
部署根目录、软链接权限和保留版本数量后再改工作流；复杂度中等，但切换和回滚都是
一次软链接更新。

## 功能范围

- 本地 MP4/MOV 选择和 Canvas 预览
- Rotorflight `.BBL` 日志解析与飞行片段选择
- 双摇杆、Logo 和四个可配置数据槽的 HUD
- 视频与日志时间偏移同步
- HUD 拖动、缩放、Logo 和主题颜色设置
- 浏览器支持情况下的 MP4 导出

首要支持 Chrome 和 Edge，以及浏览器可解码的 H.264/AAC MP4/MOV。

## Parser 许可证

`src/parser/rf-parser-bundle.js` 包含 GPL-3.0 许可的 Rotorflight Blackbox parser
代码。许可证文本保存在
`LICENSES/rotorflight-blackbox-GPL-3.0.txt`，本项目标记为
`GPL-3.0-only`。
