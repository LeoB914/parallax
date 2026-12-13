import { randomUUID } from 'node:crypto'
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { BrowserWindow, app, ipcMain } from 'electron'

/**
 * MCP server: the door for AI programs.
 *
 * Claude Code, OpenCode and any other MCP-capable program connect here and
 * edit the open models live. The AI runs in the user's own program with
 * their own access -- Parallax itself talks to no AI provider and needs no
 * key.
 *
 * The main process does not know the models; it forwards every tool call
 * to the UI (ai/useMcp.ts) and passes the answer back.
 */

export const MCP_PORT = 47110
const HOST = '127.0.0.1'
export const MCP_URL = `http://${HOST}:${MCP_PORT}/mcp`

export interface McpStatus {
  state: 'starting' | 'running' | 'error'
  url: string
  message?: string
  /** Time of the last call from an AI program, or null. */
  lastActivity: number | null
}

type ToolResult = { ok: true; data: unknown } | { ok: false; message: string }

const INSTRUCTIONS = `Parallax is a desktop modelling tool. BPMN 2.0 and EPC are complete; Petri nets, ERM and UML are work in progress.
Everything you change appears live in the user's window, and every edit_model call is a single undo step for the user.
Workflow: list_models (or create_model) -> get_model (element types, variants, current elements, validation problems) -> edit_model.
Coordinates are absolute and refer to the top-left corner. Follow the flow_direction from get_model, leave about 60 px between elements and do not overlap existing ones.
In an EPC, events and functions alternate, only connectors split or join, and no OR/XOR split follows an event.
Write labels in the user's language. After editing, look at the returned problems and fix them if they are yours.`

const OPERATION_SCHEMA = {
  type: 'object',
  properties: {
    op: { type: 'string', enum: ['add_node', 'add_edge', 'update', 'delete', 'move'] },
    ref: { type: 'string', description: 'add_node/add_edge: your own name for the new element; later operations in the same call may use it instead of an id' },
    id: { type: 'string', description: 'update/delete/move: id of an existing element (or a ref from this call)' },
    type: { type: 'string', description: 'add_node/add_edge/update: a type from get_model. Omit on add_edge to infer the right connection type' },
    variant: { type: 'string', description: 'add_node/update: variant key from get_model, e.g. the event definition of a BPMN event' },
    label: { type: 'string' },
    x: { type: 'number', description: 'add_node/move: left edge' },
    y: { type: 'number', description: 'add_node/move: top edge' },
    source: { type: 'string', description: 'add_edge: id or ref' },
    target: { type: 'string', description: 'add_edge: id or ref' }
  },
  required: ['op']
}

const MODEL_ID = { type: 'string', description: 'Id from list_models. Omit to use the model the user is looking at.' }

/** Must match the handlers in ai/useMcp.ts. */
const TOOLS = [
  {
    name: 'list_models',
    description: 'Lists the models open in Parallax, with id, title, language and whether the user is looking at it.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'get_model',
    description:
      'Returns a model: its elements and connections, the element and connection types its language allows (with sizes and variants) and the current validation problems.',
    inputSchema: { type: 'object', properties: { model_id: MODEL_ID } }
  },
  {
    name: 'edit_model',
    description:
      'Changes a model live in the user\'s window. Operations run in order; ones that break the notation\'s rules are skipped and reported. Returns the ids of new elements (by ref), skipped steps and the validation problems afterwards.',
    inputSchema: {
      type: 'object',
      properties: {
        model_id: MODEL_ID,
        summary: { type: 'string', description: 'One short sentence in the user\'s language describing the change; shown to the user and in the undo menu.' },
        operations: { type: 'array', items: OPERATION_SCHEMA }
      },
      required: ['summary', 'operations']
    }
  },
  {
    name: 'create_model',
    description: 'Opens a new, empty model in a new tab and shows it to the user. Returns its id.',
    inputSchema: {
      type: 'object',
      properties: {
        language: { type: 'string', enum: ['bpmn', 'epc', 'petri', 'erm', 'uml'] },
        title: { type: 'string' }
      },
      required: ['language']
    }
  }
]

let status: McpStatus = { state: 'starting', url: MCP_URL, lastActivity: null }

function setStatus(partial: Partial<McpStatus>): void {
  status = { ...status, ...partial }
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send('mcp:status', status)
}

/** Pending requests to the UI, by id. */
const isOpen = new Map<string, (result: ToolResult) => void>()

function callRenderer(name: string, args: unknown): Promise<ToolResult> {
  const win = BrowserWindow.getAllWindows()[0]
  if (!win) return Promise.resolve({ ok: false, message: 'Parallax has no open window right now.' })
  const id = randomUUID()
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      isOpen.delete(id)
      resolve({ ok: false, message: 'Parallax did not answer in time. Is the window still loading?' })
    }, 15_000)
    isOpen.set(id, (result) => {
      clearTimeout(timer)
      isOpen.delete(id)
      resolve(result)
    })
    win.webContents.send('mcp:call', { id, name, args })
  })
}

function createMcpServer(): Server {
  const server = new Server({ name: 'parallax', version: app.getVersion() }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS })
  // Even listing the tools shows that an AI program is connected.
  server.setRequestHandler(ListToolsRequestSchema, () => {
    setStatus({ lastActivity: Date.now() })
    return { tools: TOOLS }
  })
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    setStatus({ lastActivity: Date.now() })
    const result = await callRenderer(request.params.name, request.params.arguments ?? {})
    return result.ok
      ? { content: [{ type: 'text', text: JSON.stringify(result.data) }] }
      : { content: [{ type: 'text', text: result.message }], isError: true }
  })
  return server
}

const ALLOWED_HOSTS = new Set([`${HOST}:${MCP_PORT}`, `localhost:${MCP_PORT}`])

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Protection against DNS rebinding: a web page in the browser must not
  // change anything here. Browsers always send an Origin header, AI programs
  // do not.
  if (!ALLOWED_HOSTS.has(req.headers.host ?? '') || req.headers.origin !== undefined) {
    res.writeHead(403).end()
    return
  }
  if (req.url?.split('?')[0] !== '/mcp') {
    res.writeHead(404).end()
    return
  }
  if (req.method !== 'POST') {
    // Stateless: no event stream via GET, no session to end via DELETE.
    res.writeHead(405, { Allow: 'POST' }).end()
    return
  }
  // A separate server per request -- as the SDK recommends for stateless operation.
  const server = createMcpServer()
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res)
}

export function startMcpServer(): void {
  ipcMain.handle('mcp:status', () => status)
  ipcMain.on('mcp:result', (_event, id: string, result: ToolResult) => isOpen.get(id)?.(result))

  const http = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      console.error('MCP request failed:', error)
      if (!res.headersSent) res.writeHead(500).end()
    })
  })
  http.on('error', (error: NodeJS.ErrnoException) => {
    setStatus({
      state: 'error',
      message:
        error.code === 'EADDRINUSE'
          ? `Port ${MCP_PORT} is already used by another program, so AI programs cannot connect.`
          : 'The interface for AI programs could not be started.'
    })
  })
  http.listen(MCP_PORT, HOST, () => setStatus({ state: 'running', message: undefined }))
}
