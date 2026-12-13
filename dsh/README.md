# DA for DeepSeek Harness

Type `/da` in a DeepSeek Harness conversation to bring up 奥德刚, the DA desktop buddy. It sways harder the busier the agent is, and knocks on the screen when an approval waits for you. It never comes up uncalled. The first `/da` downloads about 100 MB (Electron and Live2D Cubism Core) and takes a minute or two.

Install: **Plugins** > **Add plugin**, then enter `https://github.com/PYCST-DDZYL/DA-plugin`.

The plugin keeps a tiny log per conversation in `~/.da-plugin/dsh/` with tool names and turn boundaries only. It holds no prompt text, arguments or output, and is deleted after two days.
