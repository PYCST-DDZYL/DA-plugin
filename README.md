# DA plugin · 晃晃

一个住在桌面上的 Live2D 小人，跟着 Claude Code 一起干活：Claude 越忙，它晃得越猛；闲下来就轻轻摇；做完了会庆祝，等你回复时会歪头看着你。

*A Live2D desktop buddy for Claude Code: the busier Claude is, the harder it sways.*

| 状态 | 什么时候 | 样子 |
|---|---|---|
| 闲着 | 没有任务在跑 | 轻轻左右摇，偶尔眨眼 |
| 思考 | 任务开始，还没调用工具 | 慢晃 |
| 中晃 → 快晃 → 狂晃 | 工具调用越来越密集 | 一级一级往上加，不会直接跳到狂晃；快晃甩汗，狂晃吐舌 |
| 等你回复 | Claude 问了你问题 | 几乎不动，歪头看你 |
| 做完了 | 一轮任务结束 | 张嘴笑，蹦跳一下 |

## 安装（两步）

需要：[Claude Code](https://claude.com/claude-code) 和 [Node.js](https://nodejs.org)（选 LTS 版）。

在 Claude Code 里依次输入：

```
/plugin marketplace add PYCST-DDZYL/DA-plugin
/plugin install da-plugin@da-plugin
```

然后重开一个 Claude Code 对话，晃晃就会出来。

第一次启动会自动下载它需要的组件（Electron 和 Live2D 运行库，约 100MB），一般要 1～3 分钟，装好后它会自己出现。下载 GitHub 失败时会自动换国内镜像。

## 怎么用

- **拖动**：左键按住拖到任何地方
- **缩放**：滚轮，或在设置里按 ＋ / －（最大不超过屏幕高度的四成）
- **设置**：鼠标移到它身上点右上角的 ⚙，或右键它。里面能开关转头、扭身、眨眼、甩汗、吐舌、笑脸、歪头、蹦跳，调晃动幅度和速度，还能「试晃一遍」把所有状态演示一遍
- **找不到了**：在 Claude Code 里输入 `/DA`，它会跳到鼠标所在那块屏幕的右下角
- **什么时候走**：所有 Claude Code 对话都关掉后它会自己退出；下次开对话再回来。也可以在设置里点「退出晃晃」

普通的 Claude 聊天不会叫出晃晃，只有 Claude Code 对话会。

## 常见问题

**装完没出来？** 输入 `/DA`，它会告诉你哪里出了问题。最常见的是没装 Node.js。

**手动安装 / 想自己改代码？**

```
git clone https://github.com/PYCST-DDZYL/DA-plugin
cd DA-plugin/app
npm run setup     # 下载 Electron 和 Live2D 运行库
npm start         # 直接启动晃晃
npm test          # 跑测试
```

**支持哪些系统？** 在 Windows 10/11 上开发并测试过。macOS 和 Linux 的代码路径已经写好，但还没在真机上测过，欢迎反馈。

## 工作原理

晃晃只读 Claude Code 写在本机的对话记录（`~/.claude/projects/**/*.jsonl`）里**新追加**的内容，从中判断有没有在调用工具、调用得多密集、是不是在等你回复。晃晃本体不联网、不上传任何东西，也不看你们聊了什么：只看消息类型、工具名，以及「被中断」这个标记。

- `hooks/register.tsx`：Claude Code 插件，每次开对话时启动晃晃，提供 `/DA` 命令
- `app/`：晃晃本体（Electron + [pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)）
  - `activity.js`：把对话记录变成「忙碌等级」
  - `renderer.js`：驱动 Live2D 模型摇晃，物理效果用的是模型作者自己做的
  - `scripts/setup.js`：第一次运行时的安装脚本

## 素材与许可

- 本项目代码以 **GPL-3.0** 发布，见 [LICENSE](LICENSE)。
- 角色模型「刚的门」来自 [Xnmk029/L2D_library](https://github.com/Xnmk029/L2D_library)（GPL-3.0）。本项目只把文件改名为 `buddy.*`，模型本身和物理设置没有改动。感谢原作者。
- pixi.js、pixi-live2d-display 为 MIT 许可，见 [app/vendor/THIRD_PARTY_NOTICES.md](app/vendor/THIRD_PARTY_NOTICES.md)。
- **Live2D Cubism Core** 是 Live2D 公司的专有软件，**不包含在本仓库里**，安装时从 Live2D 官网下载。使用即表示你同意 [Live2D Proprietary Software License Agreement](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html)。

本项目是个人粉丝作品，与 Anthropic 没有任何关联，也未获其认可。Claude 和 Claude Code 是 Anthropic 的商标。
