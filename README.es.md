<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">Un pequeño personaje, «DA», que vive en tu escritorio y trabaja junto a Claude Code o Codex.</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-555?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-555?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-e8743b?style=for-the-badge"></a>
</p>

---

## Qué hace

- Cuanto más trabaja la IA, más se bambolea DA; celebra cuando termina
- Cuando la IA espera a que permitas algo, DA golpea la pantalla; si tardas, rebota, y si tardas más, se duerme
- Cuando está libre, de vez en cuando mira a los lados, guiña un ojo, tararea, hace globos de chicle o se echa una siesta
- Haz clic en él y reacciona
- Con varias conversaciones abiertas, sigue a aquella desde la que lo llamaste; escribe `/DA` (`$DA` en Codex) en otra para cambiar

## Instalación (Claude Code)

Envía esto a Claude Code y luego abre una conversación nueva:

```
Instálame este plugin de Claude Code: https://github.com/PYCST-DDZYL/DA-plugin
Ejecuta en orden:
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
(Si no encuentras el comando claude, usa el programa al que apunta la variable de entorno CLAUDE_CODE_EXECPATH)
```

## Instalación (Codex)

Envía esto a Codex:

```
Instálame este plugin de Codex: https://github.com/PYCST-DDZYL/DA-plugin
Ejecuta en orden:
codex plugin marketplace add PYCST-DDZYL/DA-plugin
codex plugin add da-plugin@da-plugin
Después ejecuta una vez codex/start.ps1 del plugin (macOS / Linux: codex/start.sh), fuera
del sandbox: descarga lo que DA necesita (unos 100 MB) y hace aparecer a DA
Al terminar, dime que abra DA plugin en la página Plugins y confíe en sus Hooks, y que $DA lo llama
```

Queda un paso, y es tuyo (Codex solo ejecuta los hooks de un plugin cuando los apruebas):

- App de Codex: la página Plugins → abre DA plugin → pulsa «Trust all» en su sección Hooks
- CLI de Codex: escribe `/hooks` y marca como confiables las entradas de DA plugin

Después DA aparece con cada conversación nueva, llama al cristal cuando Codex espera tu aprobación y aparece en un segundo cuando escribes `$DA`.
Para llamarlo a mano, escribe `$DA` (Codex llama a las skills de un plugin con `$`, no con `/`).

## Cómo se usa

Mover: arrastrar · Tamaño: rueda del ratón · Ajustes: clic derecho · No aparece: escribe `/DA` (`$DA` en Codex)

Desinstalar: `claude plugin uninstall da-plugin@da-plugin` en Claude Code, `codex plugin remove da-plugin@da-plugin` en Codex
