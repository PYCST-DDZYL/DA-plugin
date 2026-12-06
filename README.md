<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">
  一个住在桌面上的 Live2D 小人「DA」，跟着 Claude Code 一起干活。<br>
  Claude 越忙，它晃得越猛；闲下来轻轻摇；做完了庆祝；等你回复时歪头看着你。
</p>

---

## 安装

把下面这段话发给 Claude Code（桌面版 Code 页），等它装完，**开一个新对话**，晃晃就出来了：

```
帮我安装 DA plugin：依次运行
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
（找不到 claude 命令就用环境变量 CLAUDE_CODE_EXECPATH 指向的程序代替）
```

第一次出来前会自动下载约 100MB 的组件，一般 1 分钟内。

## 怎么用

- **拖动**：左键按住拖，可以拖到任何一块屏幕
- **大小**：滚轮
- **设置**：右键它，或点它右上角的 ⚙
- **找不到了**：在 Claude Code 里输入 `/DA`
- **让它走**：设置 › 找回与退出 › 退出晃晃

设置里有三样：

- **显示方式**：「一直留在桌面」打开 → 在哪都能看到它；关掉 → 只在 Claude Code 的 Code 页出现，切到 Chat、微信、浏览器等就藏起来，Claude Code 关掉它也走
- **大小与位置**：调大小、回到右下角
- **试晃一遍**：把所有动作演示一遍

## 常见问题

**没出来 / 下载失败？** 在 Claude Code 里输入 `/DA`，它会出来或告诉你哪步出错。下载失败一般是网络问题，会自动换国内镜像，再不行检查代理后输入 `/DA` 重试。

**更新 / 卸载？** 让 Claude Code 运行 `claude plugin update da-plugin@da-plugin` 或 `claude plugin uninstall da-plugin@da-plugin`。

**会上传我的数据吗？** 不会。它只在本机看 Claude 是不是在调用工具，不看聊天内容，也不联网（除了第一次下载组件）。

> 目前主要支持 Windows。macOS / Linux 能装，但还没在真机上测过。
