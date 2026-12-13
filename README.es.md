<h1 align="center">DA plugin · 奥德刚</h1>

<p align="center">Un pequeño personaje, «奥德刚» (Aodegang), que vive en tu escritorio y trabaja junto a tu agente de programación con IA.</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-555?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-555?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-e8743b?style=for-the-badge"></a>
</p>

<p align="center">
  <img src="docs/wobble.webp" width="220" alt="Cuanto más trabaja la IA, más se bambolea 奥德刚">
  <img src="docs/knock.webp" width="220" alt="Golpea la pantalla cuando la IA te espera">
  <img src="docs/sleep.webp" width="220" alt="Si tardas demasiado, se duerme">
</p>
<p align="center"><sub>Cuanto más trabaja la IA, más se bambolea 奥德刚 · Golpea la pantalla cuando la IA te espera · Si tardas demasiado, se duerme</sub></p>

---

## Qué hace

- Cuanto más trabaja la IA, más se bambolea 奥德刚; celebra cuando termina
- Cuando la IA espera a que permitas algo, 奥德刚 golpea la pantalla; si tardas, rebota, y si tardas más, se duerme
- Cuando está libre, de vez en cuando mira a los lados, guiña un ojo, tararea, hace globos de chicle o se echa una siesta
- Haz clic en él y reacciona
- Con varias conversaciones abiertas, sigue a aquella desde la que lo llamaste; llámalo una vez en otra para cambiar

## Cómo llamarlo

| Dónde | Escribe |
| --- | --- |
| Claude Code | `/da` |
| Codex | `$DA` |
| DeepSeek Harness | `/da` |
| Antigravity | `/da`, elige da en el menú que aparece y pulsa Enter para enviar; la primera vez pide permiso para el comando: elige «always allow» y no vuelve a preguntar |

La primera llamada descarga unos 100 MB: espera un minuto o dos. Nunca aparece por su cuenta: solo cuando lo llamas.

## Visualización

Clic derecho → «显示方式» (Display) → «在所有软件里都显示» (mostrar en todas las apps):

- **Activado** (por defecto): aparece sobre cualquier app
- **Desactivado**: solo aparece con un agente de programación (Claude Code, Codex, DeepSeek Harness, Antigravity) al frente

## Instalación (Claude Code)

Envía esto a Claude Code:

```
Instálame este plugin de Claude Code: https://github.com/PYCST-DDZYL/DA-plugin
Ejecuta en orden:
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
(Si no encuentras el comando claude, usa el programa al que apunta la variable de entorno CLAUDE_CODE_EXECPATH)
```

Luego abre una conversación nueva y escribe `/da` para llamarlo.

## Instalación (Codex)

En la app de ChatGPT cambia a **Codex** (no Chat ni Work) y envía esto:

```
Instálame este plugin de Codex: https://github.com/PYCST-DDZYL/DA-plugin
Ejecuta en orden (si el sandbox bloquea alguno, pide ejecutarlo fuera del sandbox):
codex plugin marketplace add PYCST-DDZYL/DA-plugin
codex plugin add da-plugin@da-plugin
Después ejecuta una vez codex/start.ps1 del plugin (con powershell -ExecutionPolicy Bypass -File;
macOS / Linux: codex/start.sh), fuera
del sandbox: descarga lo que 奥德刚 necesita (unos 100 MB) y hace aparecer a 奥德刚
Al terminar, dime que $DA lo llama
```

Una vez instalado, escribe `$DA` para llamarlo. También se recomienda confiar en sus hooks (opcional; funciona sin ello): en la app de Codex abre DA plugin en la página Plugins y pulsa «Trust all» en Hooks; en la CLI escribe `/hooks`.

## Instalación (DeepSeek Harness)

En la app de escritorio de DeepSeek Harness, envía esto:

```
Instálame este plugin: https://github.com/PYCST-DDZYL/DA-plugin
Usa install_bundle de plugin_manager con target github:PYCST-DDZYL/DA-plugin
```

Después abre una conversación nueva y escribe `/da` para llamarlo. También puedes instalarlo tú: Plugins → Add plugin, e introduce `github:PYCST-DDZYL/DA-plugin`.

## Instalación (Antigravity)

En Antigravity (la app de escritorio o la CLI agy), envía esto:

```
Instálame este plugin de Antigravity: https://github.com/PYCST-DDZYL/DA-plugin
Clónalo con git en ~/.gemini/config/plugins/da-plugin (en Windows %USERPROFILE%\.gemini\config\plugins\da-plugin; si ya está, haz git pull dentro)
Luego ejecuta una vez su antigravity/install.ps1 (con powershell -ExecutionPolicy Bypass -File; en macOS / Linux: sh antigravity/install.sh)
```

Después abre una conversación nueva y escribe `/da` para llamarlo.

## Más

Mover: arrastrar · Tamaño: rueda del ratón · Ajustes: clic derecho · No lo encuentras: llámalo otra vez y salta a la pantalla donde está el ratón

Probado en Windows y macOS; Linux debería funcionar, pero no se ha probado en un equipo real.

Si algo falla: 奥德刚 anota por qué se cerró en `%USERPROFILE%\.da-plugin\da.log` (macOS / Linux: `~/.da-plugin/da.log`); adjúntalo a un issue.

Desinstalar: `claude plugin uninstall da-plugin@da-plugin` en Claude Code, `codex plugin remove da-plugin@da-plugin` en Codex, quita da-plugin en la página Plugins de DeepSeek Harness, borra las carpetas `~/.gemini/config/plugins/da-plugin` y `~/.gemini/config/skills/da` para Antigravity
