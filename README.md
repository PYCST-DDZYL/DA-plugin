<p align="center">
  <img src=".claude-plugin/icon.png" width="160" alt="晃晃">
</p>

<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">
  一个住在桌面上的 Live2D 小人，跟着 Claude Code 一起干活。<br>
  Claude 越忙，它晃得越猛；闲下来轻轻摇；做完了庆祝；等你回复时歪头看着你。<br>
  <sub>A Live2D desktop buddy for Claude Code: the busier Claude is, the harder it sways.</sub>
</p>

---

## 安装

**不需要装任何别的东西**，只要你在用 Claude Code（桌面版、终端版、VS Code 里的都行）。

### 最简单：让 Claude Code 自己装

把下面这段话原样发给 Claude Code：

```
帮我安装 DA plugin（https://github.com/PYCST-DDZYL/DA-plugin）。
依次运行这两条命令（如果找不到 claude 命令，就用环境变量 CLAUDE_CODE_EXECPATH 指向的那个程序代替 claude）：
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
装好后告诉我。
```

然后**重启 Claude Code**（或开一个新的 Claude Code 对话）。

晃晃第一次会自己下载需要的组件（约 100MB，一般 1 分钟内），装好就出现在屏幕右下角。以后每次开 Claude Code，它都会自动出来。

### 或者自己输命令

在 Claude Code 输入框里依次输入（或者在终端里把开头的 `/` 换成 `claude `）：

```
/plugin marketplace add PYCST-DDZYL/DA-plugin
```
```
/plugin install da-plugin@da-plugin
```

再重启 Claude Code。

### macOS / Linux

步骤和上面完全一样。另外需要电脑上有 `curl`（macOS 自带）；Linux 还需要 `unzip`（没有的话运行 `sudo apt install unzip`）。

> macOS 和 Linux 的安装脚本已经写好，也做过模拟测试，但还没在真机上跑过。遇到问题欢迎提 [Issue](https://github.com/PYCST-DDZYL/DA-plugin/issues)，或者把报错直接发给 Claude Code / Codex，让它对照下面的「常见问题」帮你修。

## 怎么用

| 想做什么 | 怎么做 |
|---|---|
| 挪位置 | 左键按住拖，可以拖到任何一块屏幕 |
| 变大变小 | 滚轮；或在设置里按 ＋ / － |
| 打开设置 | 鼠标移到它身上点右上角 ⚙，或右键它 |
| 找不到它了 | 在 Claude Code 里输入 **`/DA`**，它会跳到鼠标所在屏幕的右下角 |
| 让它走 | 设置 › 找回与退出 › 退出晃晃（下次开 Claude Code 会回来） |

**设置里能调的：**

- **显示方式**：「一直留在桌面」打开时，切到任何软件、任何屏幕，甚至关掉 Claude Code，它都在；关掉时，只有 Claude Code 窗口在最前面时才出现，Claude Code 退出它也跟着走
- **动作效果**：转头、扭身、眨眼、眼珠乱转、张嘴；表情里还有甩汗、吐舌、笑脸、歪头、蹦跳
- **晃动**：幅度（温柔 / 正常 / 夸张）、速度（慢 / 正常 / 快），「试晃一遍」能把所有状态演示一遍
- **大小与位置**：＋ / － 调大小，会按屏幕自动限制在合适范围（小笔记本不会大得离谱，换到另一块屏幕也会自动适配）

## 它什么时候怎么晃

| 状态 | 什么时候 | 样子 |
|---|---|---|
| 闲着 | 没有任务在跑 | 轻轻左右摇，偶尔眨眼 |
| 思考 | 任务开始，还没调用工具 | 慢晃 |
| 中晃 → 快晃 → 狂晃 | 工具调用越来越密集 | 一级一级往上加，不会突然跳到狂晃；快晃甩汗，狂晃吐舌 |
| 等你回复 | Claude 问了你问题 | 几乎不动，歪头看着你 |
| 做完了 | 一轮任务结束 | 笑着蹦一下 |

## 常见问题

**装完没看到它？**
在 Claude Code 里输入 `/DA`。它会出来，或者告诉你哪一步出了问题。

**提示「安装失败：Electron could not be downloaded」？**
网络连不上 GitHub。安装程序会自动再试国内镜像（npmmirror）；两个都不通的话，检查一下代理或 VPN，然后输入 `/DA` 重试。

**只想在 Claude Code 里看到它，切走就藏起来？**
设置 › 显示方式 › 关掉「一直留在桌面」。（这个功能目前只在 Windows 上有效；在 Claude 桌面版里它分不出 Chat 页和 Code 页，只要 Claude 窗口在前面就会显示。）

**怎么更新？**
让 Claude Code 运行 `claude plugin update da-plugin@da-plugin`，再重启 Claude Code。

**怎么卸载？**
让 Claude Code 运行 `claude plugin uninstall da-plugin@da-plugin`。

**它会上传我的数据吗？**
不会。晃晃只在本机读 Claude Code 的对话记录里**新增**的那几行，看的是「有没有在调用工具、调用的是什么工具、是不是在等你回复」，不看你们聊了什么，也不联网（只有第一次安装时下载组件）。

## 想自己改代码

```
git clone https://github.com/PYCST-DDZYL/DA-plugin
cd DA-plugin/app
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1     # Windows；macOS/Linux 用 sh scripts/setup.sh
node_modules\electron\dist\electron.exe .                       # 直接启动晃晃
node test\activity.test.js                                      # 跑测试（需要 Node.js）
```

| 文件 | 干什么的 |
|---|---|
| `hooks/register.tsx` | Claude Code 插件：开对话时启动晃晃，提供 `/DA` |
| `app/main.js` | 窗口、拖动、缩放、显示方式、设置面板 |
| `app/activity.js` | 读对话记录，算出现在有多忙 |
| `app/renderer.js` | 驱动 Live2D 模型晃动（物理效果是模型作者自己做的） |
| `app/foreground.js` | Windows 上判断最前面的窗口是不是 Claude Code |
| `app/scripts/setup.ps1` / `setup.sh` | 第一次运行时的安装脚本 |
