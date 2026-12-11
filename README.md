<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">住在桌面上的小人「DA」，跟着 Claude Code 或 Codex 一起干活。</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-e8743b?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-555?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-555?style=for-the-badge"></a>
</p>

---

## 它会干嘛

- AI 越忙，它晃得越厉害；做完了会庆祝
- AI 等你点允许时，它敲屏幕；等久了原地弹跳，再久就睡着
- 闲着时偶尔东张西望、眨眼、哼小曲、吹泡泡糖、打个盹
- 点它一下，它会有反应
- 同时开着几个对话时，它只跟着叫它出来的那个；在别的对话里输入 `/DA`（Codex 里是 `$DA`）就换过去

## 安装（Claude Code）

把这段话发给 Claude Code，装完开一个新对话：

```
帮我安装这个 Claude Code 插件：https://github.com/PYCST-DDZYL/DA-plugin
依次运行：
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
（找不到 claude 命令就用环境变量 CLAUDE_CODE_EXECPATH 指向的程序代替）
```

## 安装（Codex）

把这段话发给 Codex：

```
帮我安装这个 Codex 插件：https://github.com/PYCST-DDZYL/DA-plugin
依次运行：
codex plugin marketplace add PYCST-DDZYL/DA-plugin
codex plugin add da-plugin@da-plugin
最后在沙盒外运行一次插件里的 codex/start.ps1（macOS / Linux 是 codex/start.sh），
它会下载 DA 需要的东西（约 100 MB）并把 DA 叫出来
全部做完后告诉我：去插件页面打开 DA plugin，在 Hooks 一栏点信任；以后输入 $DA 就能叫它
```

装完还差一步，要你自己点（Codex 规定插件的 hooks 要你同意才能运行）：

- 桌面版：插件页面 → 打开 DA plugin → Hooks 一栏点「全部信任」
- 命令行版：输入 `/hooks`，把 DA plugin 的几项都设为信任

信任之后，每开一个新对话 DA 就会自己出来，Codex 等你点允许时它会敲玻璃，输入 `$DA` 时它一秒左右就出现。
想手动叫它就输入 `$DA`（Codex 的插件技能用 `$` 叫，不是 `/`）。

## 怎么用

拖动：按住拖 · 大小：滚轮 · 设置：右键 · 没出来：输入 `/DA`（Codex 里是 `$DA`）

卸载：Claude Code 运行 `claude plugin uninstall da-plugin@da-plugin`，Codex 运行 `codex plugin remove da-plugin@da-plugin`
