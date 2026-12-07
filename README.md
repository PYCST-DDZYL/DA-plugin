<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">
  一个住在桌面上的 Live2D 小人「DA」，跟着 Claude Code 一起干活。<br>
</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-e8743b?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-555?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-555?style=for-the-badge"></a>
</p>

---

## 安装

把下面这段话发给 Claude Code，装完**开一个新对话**，DA 就出来了：

```
帮我安装这个 Claude Code 插件：https://github.com/PYCST-DDZYL/DA-plugin
依次运行：
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
（找不到 claude 命令就用环境变量 CLAUDE_CODE_EXECPATH 指向的程序代替）
```

第一次出来前会自动下载约 100MB 的组件，一般 1 分钟内。

## 怎么用

- **叫它出来**：在 Claude Code 里输入 `/DA`（小写 `/da` 也行）
- **拖动**：左键按住拖
- **大小**：滚轮
- **设置**：右键它

设置里：

- **显示方式**：「一直留在桌面」打开 → 在哪都能看到它；关掉 → 只在 Claude Code 里出现，切到 Chat、微信、浏览器等就藏起来，Claude Code 关掉它也走
- **大小与位置**：调大小、回到右下角
- **试晃一遍**：把所有动作演示一遍
- **找回与退出**：退出 DA

## 常见问题

**没出来？** 在 Claude Code 里输入 `/DA`，它会出来，或者告诉你哪一步出错（多半是网络，检查代理后再输一次 `/DA`）。

**更新？** 让 Claude Code 运行 `claude plugin marketplace update da-plugin` 和 `claude plugin update da-plugin@da-plugin`，再开新对话。

**卸载？** 让 Claude Code 运行 `claude plugin uninstall da-plugin@da-plugin`。

**会上传我的数据吗？** 不会。它只在本机看 Claude 是不是在干活，不看聊天内容。

**Mac 能用吗？** 能装能用，但还没在真机上测过；「切走就藏起来」目前只在 Windows 上有效，Mac 上关掉「一直留在桌面」时，Claude Code 开着它就一直在。
