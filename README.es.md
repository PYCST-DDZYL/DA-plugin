<h1 align="center">DA plugin · 奥德 月工</h1>

<p align="center">
  Un pequeño personaje Live2D, «DA», que vive en tu escritorio y trabaja junto a Claude Code.<br>
</p>

<p align="center">
  <a href="README.md"><img alt="简体中文" src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-555?style=for-the-badge"></a>
  <a href="README.en.md"><img alt="English" src="https://img.shields.io/badge/English-555?style=for-the-badge"></a>
  <a href="README.es.md"><img alt="Español" src="https://img.shields.io/badge/Espa%C3%B1ol-e8743b?style=for-the-badge"></a>
</p>

---

## Instalación

Envía esto a Claude Code. Cuando termine, **abre una conversación nueva** y DA aparecerá:

```
Instálame este plugin de Claude Code: https://github.com/PYCST-DDZYL/DA-plugin
Ejecuta, en orden:
claude plugin marketplace add PYCST-DDZYL/DA-plugin
claude plugin install da-plugin@da-plugin
(Si no encuentras el comando claude, usa el programa al que apunta la variable de entorno CLAUDE_CODE_EXECPATH.)
```

La primera vez descarga unos 100 MB de componentes; suele tardar menos de un minuto.

## Cómo se usa

- **Llamar a DA**: escribe `/DA` en Claude Code (en minúsculas, `/da`, también funciona)
- **Mover**: mantén pulsado el botón izquierdo y arrastra
- **Tamaño**: rueda del ratón
- **Ajustes**: clic derecho sobre DA

Por ahora el panel de ajustes está en chino:

- **显示方式 (Visualización)**: con 「一直留在桌面」 (siempre en el escritorio) activado, DA se ve en todas partes; desactivado, solo aparece con Claude Code en primer plano, se esconde al cambiar a Chat, al navegador o a otra app, y se va al cerrar Claude Code
- **大小与位置 (Tamaño y posición)**: cambia el tamaño o devuelve a DA a la esquina inferior derecha
- **试晃一遍 (Demostración)**: muestra todas las animaciones una vez
- **找回与退出 (Buscar y salir)**: cierra DA

## Preguntas frecuentes

**¿DA no aparece?** Escribe `/DA` en Claude Code. DA aparecerá, o te dirá qué paso falló (casi siempre es la red: revisa tu proxy y vuelve a escribir `/DA`).

**¿Actualizar?** Pide a Claude Code que ejecute `claude plugin marketplace update da-plugin` y `claude plugin update da-plugin@da-plugin`, y abre una conversación nueva.

**¿Desinstalar?** Pide a Claude Code que ejecute `claude plugin uninstall da-plugin@da-plugin`.

**¿Sube mis datos?** No. Solo comprueba, en tu propio ordenador, si Claude está trabajando. Nunca lee tus conversaciones.

**¿Funciona en Mac?** Se instala y funciona, pero aún no se ha probado en un Mac real. Lo de esconderse al cambiar de app de momento solo funciona en Windows; en Mac, con 「一直留在桌面」 desactivado, DA sigue visible mientras Claude Code esté abierto.
