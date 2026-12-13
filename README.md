<p align="center"><img src="src/renderer/src/assets/icon.svg" width="128" alt="Parallax logo"></p>

<h1 align="center">Parallax</h1>

<p align="center">A local desktop modelling tool on macOS and Windows designed for the <b>age of agents</b>.
<br>
Your agent can edit the open models live through a built-in MCP server.</p>

![Parallax](docs/screenshots/02-editor-light.png)

## Features

- BPMN 2.0 process and collaboration diagrams with all event variants and live validation
- Event-driven process chains (EPC) with the extended EPC objects, process interfaces, linked
  processes and live validation against the formal EPC syntax
- Import and export of BPMN 2.0 XML and EPML; export to SVG, PNG and PDF
- Unsaved models survive a crash
- Petri nets, ERM and UML are usable but still marked *in progress*, because they're not fully validated

## Install

Download a build from the releases, or build one yourself (see below). Builds are only ad-hoc
signed: on first launch macOS asks you to confirm in *System Settings → Privacy & Security →
Open Anyway*, and Windows shows SmartScreen.

## Connect your agent of choice

Run once in a terminal, then restart the AI program:

```bash
# Claude Code
claude mcp add --transport http --scope user parallax http://127.0.0.1:47110/mcp

# OpenCode
opencode mcp add parallax --global --url http://127.0.0.1:47110/mcp
```

Other MCP clients connect via *Streamable HTTP* to `http://127.0.0.1:47110/mcp`. Then ask, for
example, "Create an order process in Parallax". Every AI change is one undo step (`⌘Z`).
Parallax itself never talks to an AI provider and makes no network requests; the server only
listens on `127.0.0.1`.

## Development

Requires Node.js 22 or newer (and the Xcode Command Line Tools to build on macOS).

```bash
npm install
npm install-scripts approve esbuild   # npm 11 blocks install scripts by default
node node_modules/electron/install.js # downloads the Electron binary
npm run dev                           # start with hot reload
```

| Command | |
| --- | --- |
| `npm test` | Run the tests |
| `npm run typecheck` | Type-check main process and UI |
| `npm run build` | Type-check and bundle to `out/` |
| `npm run dist` | Build installers to `dist/` (`.dmg` on macOS, NSIS on Windows) |

## License

[Apache License 2.0](LICENSE)
