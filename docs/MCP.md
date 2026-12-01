# MCP server

`cmd/life-mcp` is a stdio MCP server. It talks to a running life server.

## Build

```bash
go build -o bin/life-mcp ./cmd/life-mcp
```

## Environment

```bash
LIFE_URL=http://127.0.0.1:18080
LIFE_USER=admin
LIFE_PASSWORD=change-me
```

The server logs in once and reuses the session cookie.

## Client configuration

Example for a client that starts MCP servers as processes:

```json
{
  "mcpServers": {
    "life": {
      "command": "/absolute/path/to/bin/life-mcp",
      "env": {
        "LIFE_URL": "http://127.0.0.1:18080",
        "LIFE_USER": "admin",
        "LIFE_PASSWORD": "change-me"
      }
    }
  }
}
```

Do not commit this file. Keep real credentials in a private local file.

## Tools

| Tool | Input | Result |
|---|---|---|
| `search_archive` | `q`, `kind`, `limit` | Grouped search result JSON. |
| `get_day` | `date` | One day with notes, messages and money. |
| `get_period` | `from`, `to` | Days in a range. |
| `list_books` | `q` | Book list. |
| `list_albums` | `q` | Album list from Navidrome. |
| `get_album` | `id` | Album and tracks. |
| `get_health` | none | Server health. |

## Protocol

The server supports the MCP stdio transport:

- `initialize`
- `notifications/initialized`
- `tools/list`
- `tools/call`
- `ping`

Messages are newline-delimited JSON-RPC 2.0.
