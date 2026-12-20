<h1 align="center">DA plugin · 奥德刚</h1>

<p align="center">住在桌面上的小人「奥德刚」，陪你的 AI 编程助手一起干活。</p>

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
- 在哪个软件里叫它，它就只跟哪个软件的那个对话，别的软件干活它不动；想换就在别处再叫它一次
- 同时开好几个对话？右键 →「跟着哪些对话动」，可以改成同一个软件的所有对话一起算，或者所有软件一起算

## 怎么叫它出来

| 在哪里 | 输入 |
| --- | --- |
| Claude Code | `/da` |
| Codex | `$DA` |
| DeepSeek Harness | `/da` |
| Antigravity | `/da`，在弹出的菜单里选 da，再回车发送；第一次会问要不要允许，选「总是允许」以后就不问了 |

第一次叫要下载约 100 MB，等一两分钟。不叫它，它不会自己冒出来。

## 显示方式

右键 →「显示方式」→「在所有软件里都显示」：

- **开着**（默认）：在任何软件界面都显示
- **关着**：只在编程智能体（Claude Code、Codex、DeepSeek Harness、Antigravity）在最前面时出现

## 安装（Claude Code）

把这段话发给 Claude Code：

```
帮我安装这个 Claude Code 插件：https://github.com/PYCST-DDZYL/DA-plugin
依次运行：
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
（找不到 claude 命令就用环境变量 CLAUDE_CODE_EXECPATH 指向的程序代替）
```

装完开一个新对话，输入 `/da` 叫它出来。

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

装好后输入 `$DA` 叫它出来。建议再信任一下它的 hooks（不信任也能用）：桌面版在插件页面打开 DA plugin，Hooks 一栏点「全部信任」；命令行版输入 `/hooks`。

## 安装（DeepSeek Harness）

在 DeepSeek Harness 桌面版里把这段话发过去：

```
帮我安装这个插件：https://github.com/PYCST-DDZYL/DA-plugin
用 plugin_manager 的 install_bundle，target 填 github:PYCST-DDZYL/DA-plugin
```

装好后开一个新对话，输入 `/da` 叫它出来。也可以在「插件」→「添加插件」里填 `github:PYCST-DDZYL/DA-plugin` 自己装。

## 安装（Antigravity）

在 Antigravity（桌面版或 agy 命令行）里把这段话发过去：

```
帮我安装这个 Antigravity 插件：https://github.com/PYCST-DDZYL/DA-plugin
用 git clone 把它下载到 ~/.gemini/config/plugins/da-plugin（Windows 是 %USERPROFILE%\.gemini\config\plugins\da-plugin；已经有了就在里面 git pull）
然后运行一次它里面的 antigravity/install.ps1（用 powershell -ExecutionPolicy Bypass -File 运行；macOS / Linux 是 sh antigravity/install.sh）
```

装好后开一个新对话，输入 `/da` 叫它出来。

## 更新到最新版

装过的人把对应的这段发给你的智能体就行，更新完重新叫一次 DA：

- Claude Code：`claude plugin marketplace update da-plugin`，再 `claude plugin update da-plugin@da-plugin`，然后开一个新对话
- Codex：`codex plugin marketplace upgrade`，再 `codex plugin add da-plugin@da-plugin`
- DeepSeek Harness：照上面的安装再装一次（install_bundle，target 填 `github:PYCST-DDZYL/DA-plugin`）
- Antigravity：在 `~/.gemini/config/plugins/da-plugin` 里 `git pull`，再运行一次 `antigravity/install.ps1`（macOS / Linux 是 `sh antigravity/install.sh`）

## 其他

拖动：按住拖 · 大小：滚轮 · 设置：右键 · 找不到它：再叫一次，它会跳到鼠标所在的屏幕

Windows 和 macOS 上都实测过；Linux 应该能用，但还没在真机上试过。

出问题时：奥德刚每次退出的原因记在 `%USERPROFILE%\.da-plugin\da.log`（macOS / Linux 是 `~/.da-plugin/da.log`），提 issue 时附上它。
