<h1 align="center">DA plugin · 奥德刚</h1>

<p align="center">住在桌面上的小人「奥德刚」，跟着 Claude Code、Codex、DeepSeek Harness 或 Antigravity 一起干活。</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-e8743b?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-555?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-555?style=for-the-badge"></a>
</p>

<p align="center">
  <img src="docs/wobble.webp" width="220" alt="AI 越忙，奥德刚晃得越猛">
  <img src="docs/knock.webp" width="220" alt="AI 等你点允许时，它敲屏幕">
  <img src="docs/sleep.webp" width="220" alt="等太久，它就睡着了">
</p>
<p align="center"><sub>AI 越忙，奥德刚晃得越猛 · AI 等你点允许时，它敲屏幕 · 等太久，它就睡着了</sub></p>

---

## 它会干嘛

- AI 越忙，它晃得越厉害；做完了会庆祝
- AI 等你点允许时，它敲屏幕；等久了原地弹跳，再久就睡着
- 闲着时偶尔东张西望、眨眼、哼小曲、吹泡泡糖、打个盹
- 点它一下，它会有反应
- 同时开着几个对话时，它只跟着叫它出来的那个；在别的对话里叫它一次（Claude Code 输入 `/DA`，Codex 输入 `$DA`，DeepSeek Harness 和 Antigravity 输入 `/da`）就换过去

## 安装（Claude Code）

把这段话发给 Claude Code：

```
帮我安装这个 Claude Code 插件：https://github.com/PYCST-DDZYL/DA-plugin
依次运行：
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
（找不到 claude 命令就用环境变量 CLAUDE_CODE_EXECPATH 指向的程序代替）
```

装完开一个新对话，输入 `/DA` 叫奥德刚出来（第一次要下载约 100 MB，等一两分钟）。不叫它，它不会自己冒出来。

## 安装（Codex）

在 ChatGPT 应用里切到 **Codex**（不是聊天或 Work），把这段话发过去：

```
帮我安装这个 Codex 插件：https://github.com/PYCST-DDZYL/DA-plugin
依次运行（被沙盒拦住就申请在沙盒外运行）：
codex plugin marketplace add PYCST-DDZYL/DA-plugin
codex plugin add da-plugin@da-plugin
最后在沙盒外运行一次插件里的 codex/start.ps1（用 powershell -ExecutionPolicy Bypass -File 运行；
macOS / Linux 是 codex/start.sh），
它会下载奥德刚需要的东西（约 100 MB）并把奥德刚叫出来
全部做完后告诉我：以后输入 $DA 就能叫它
```

装好后输入 `$DA` 就能叫它，发出去一秒左右它就出来（Codex 的 `/` 只能放它自带的命令，所以这里用 `$DA`）。奥德刚开着时，在 ChatGPT 的聊天或 Work 里输入 `$DA` 也能叫它。Codex 等你点允许时，它会敲玻璃。

建议再信任一下它的 hooks（不信任也能正常用）：桌面版在插件页面打开 DA plugin，Hooks 一栏点「全部信任」；命令行版输入 `/hooks`。

## 安装（DeepSeek Harness）

在 DeepSeek Harness 桌面版里把这段话发过去：

```
帮我安装这个插件：https://github.com/PYCST-DDZYL/DA-plugin
用 plugin_manager 的 install_bundle，target 填 github:PYCST-DDZYL/DA-plugin
```

装好后开一个新对话，输入 `/da` 叫奥德刚出来（第一次要下载约 100 MB，等一两分钟，装好会自己出来）。DeepSeek 等你批准或回答问题时，它会敲玻璃。也可以在「插件」→「添加插件」里填 `github:PYCST-DDZYL/DA-plugin` 自己装。

## 安装（Antigravity）

在 Antigravity（桌面版、agy 命令行或 IDE 都行）里把这段话发过去：

```
帮我安装这个 Antigravity 插件：https://github.com/PYCST-DDZYL/DA-plugin
用 git clone 把它下载到 ~/.gemini/config/plugins/da-plugin（Windows 是 %USERPROFILE%\.gemini\config\plugins\da-plugin；已经有了就在里面 git pull）
```

装好后开一个新对话，输入 `/da` 叫奥德刚出来（第一次要下载约 100 MB，Antigravity 会等它下完）。

## 怎么用

拖动：按住拖 · 大小：滚轮 · 设置：右键 · 没出来：Claude Code 输入 `/DA`，Codex 输入 `$DA`，DeepSeek Harness 和 Antigravity 输入 `/da`

默认奥德刚在所有软件里都显示。想让它只在 Claude Code 或 Codex 在最前面时出现，右键 →「显示方式」，关掉「在所有软件里都显示」。

Windows 和 macOS 上都实测过；Linux 应该能用，但还没在真机上试过。

出问题时：奥德刚每次退出的原因记在 `%USERPROFILE%\.da-plugin\da.log`（macOS / Linux 是 `~/.da-plugin/da.log`），提 issue 时附上它。

卸载：Claude Code 运行 `claude plugin uninstall da-plugin@da-plugin`，Codex 运行 `codex plugin remove da-plugin@da-plugin`，DeepSeek Harness 在「插件」里移除 da-plugin，Antigravity 删掉 `~/.gemini/config/plugins/da-plugin` 文件夹
