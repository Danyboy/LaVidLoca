package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"strings"
	"time"
)

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

type tool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

type client struct {
	base  string
	user  string
	pass  string
	http  *http.Client
	ready bool
}

func newClient(base, user, pass string) *client {
	jar, _ := cookiejar.New(nil)
	return &client{
		base: strings.TrimRight(base, "/"),
		user: user,
		pass: pass,
		http: &http.Client{Jar: jar, Timeout: 60 * time.Second},
	}
}

func (c *client) login() error {
	form := url.Values{"user": {c.user}, "password": {c.pass}}
	res, err := c.http.PostForm(c.base+"/login", form)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode >= 400 {
		return fmt.Errorf("login failed: HTTP %d", res.StatusCode)
	}
	c.ready = true
	return nil
}

func (c *client) getJSON(path string, out any) error {
	if !c.ready {
		if err := c.login(); err != nil {
			return err
		}
	}
	res, err := c.http.Get(c.base + path)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusUnauthorized {
		c.ready = false
		if err := c.login(); err != nil {
			return err
		}
		return c.getJSON(path, out)
	}
	if res.StatusCode >= 400 {
		body, _ := io.ReadAll(io.LimitReader(res.Body, 2048))
		return fmt.Errorf("HTTP %d: %s", res.StatusCode, strings.TrimSpace(string(body)))
	}
	return json.NewDecoder(res.Body).Decode(out)
}

func main() {
	base := flag.String("url", envOr("LIFE_URL", "http://127.0.0.1:18080"), "life server URL")
	user := flag.String("user", envOr("LIFE_USER", "admin"), "login")
	flag.Parse()
	pass := os.Getenv("LIFE_PASSWORD")
	if pass == "" {
		log.Fatal("LIFE_PASSWORD is required")
	}
	c := newClient(*base, *user, pass)
	log.SetOutput(os.Stderr)
	log.SetFlags(0)
	log.Printf("life-mcp ready: %s", *base)

	sc := bufio.NewScanner(os.Stdin)
	sc.Buffer(make([]byte, 1024*1024), 8*1024*1024)
	enc := json.NewEncoder(os.Stdout)
	for sc.Scan() {
		line := bytes.TrimSpace(sc.Bytes())
		if len(line) == 0 {
			continue
		}
		var req rpcRequest
		if err := json.Unmarshal(line, &req); err != nil {
			_ = enc.Encode(rpcResponse{JSONRPC: "2.0", Error: &rpcError{Code: -32700, Message: "parse error"}})
			continue
		}
		resp, ok := handle(c, req)
		if ok {
			_ = enc.Encode(resp)
		}
	}
	if err := sc.Err(); err != nil {
		log.Printf("stdin: %v", err)
	}
}

func handle(c *client, req rpcRequest) (rpcResponse, bool) {
	base := rpcResponse{JSONRPC: "2.0", ID: req.ID}
	switch req.Method {
	case "initialize":
		var p struct {
			ProtocolVersion string `json:"protocolVersion"`
		}
		_ = json.Unmarshal(req.Params, &p)
		version := p.ProtocolVersion
		if version == "" {
			version = "2024-11-05"
		}
		base.Result = map[string]any{
			"protocolVersion": version,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "life", "version": "1.0.0"},
		}
		return base, true
	case "notifications/initialized":
		return base, false
	case "ping":
		base.Result = map[string]any{}
		return base, true
	case "tools/list":
		base.Result = map[string]any{"tools": tools()}
		return base, true
	case "tools/call":
		var p struct {
			Name      string          `json:"name"`
			Arguments json.RawMessage `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &p); err != nil {
			base.Error = &rpcError{Code: -32602, Message: "bad params"}
			return base, true
		}
		text, err := callTool(c, p.Name, p.Arguments)
		if err != nil {
			base.Result = map[string]any{
				"content": []map[string]any{{"type": "text", "text": err.Error()}},
				"isError": true,
			}
			return base, true
		}
		base.Result = map[string]any{
			"content": []map[string]any{{"type": "text", "text": text}},
		}
		return base, true
	default:
		base.Error = &rpcError{Code: -32601, Message: "method not found"}
		return base, true
	}
}

func tools() []tool {
	str := map[string]any{"type": "string"}
	object := func(props map[string]any, required ...string) map[string]any {
		schema := map[string]any{"type": "object", "properties": props}
		if len(required) > 0 {
			schema["required"] = required
		}
		return schema
	}
	return []tool{
		{Name: "search_archive", Description: "Search years, people, books, music, notes, messages, blogs and transactions.", InputSchema: object(map[string]any{
			"q": str, "kind": str, "limit": map[string]any{"type": "integer", "minimum": 1, "maximum": 200},
		}, "q")},
		{Name: "get_day", Description: "Get one day with notes, messages and money.", InputSchema: object(map[string]any{"date": str}, "date")},
		{Name: "get_period", Description: "Get days in a date range with full details.", InputSchema: object(map[string]any{"from": str, "to": str}, "from", "to")},
		{Name: "list_books", Description: "List or filter books.", InputSchema: object(map[string]any{"q": str})},
		{Name: "list_albums", Description: "List or search music albums.", InputSchema: object(map[string]any{"q": str})},
		{Name: "get_album", Description: "Get one music album and its tracks.", InputSchema: object(map[string]any{"id": str}, "id")},
		{Name: "get_health", Description: "Check the life server.", InputSchema: object(map[string]any{})},
	}
}

func callTool(c *client, name string, raw json.RawMessage) (string, error) {
	var a map[string]any
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &a); err != nil {
			return "", fmt.Errorf("bad arguments")
		}
	}
	str := func(k string) string {
		if v, ok := a[k]; ok {
			return fmt.Sprint(v)
		}
		return ""
	}
	switch name {
	case "get_health":
		var out any
		if err := c.getJSON("/healthz", &out); err != nil {
			return "", err
		}
		return pretty(out)
	case "get_day":
		date := str("date")
		if date == "" {
			return "", fmt.Errorf("date is required")
		}
		var out any
		if err := c.getJSON("/api/day/"+url.PathEscape(date), &out); err != nil {
			return "", err
		}
		return pretty(out)
	case "get_period":
		from, to := str("from"), str("to")
		if from == "" || to == "" {
			return "", fmt.Errorf("from and to are required")
		}
		var out any
		if err := c.getJSON("/api/period?from="+url.QueryEscape(from)+"&to="+url.QueryEscape(to), &out); err != nil {
			return "", err
		}
		return pretty(out)
	case "search_archive":
		q := str("q")
		if q == "" {
			return "", fmt.Errorf("q is required")
		}
		params := url.Values{"q": {q}}
		if k := str("kind"); k != "" {
			params.Set("kind", k)
		}
		if l := str("limit"); l != "" {
			params.Set("limit", l)
		} else {
			params.Set("limit", "80")
		}
		var out any
		if err := c.getJSON("/api/search?"+params.Encode(), &out); err != nil {
			return "", err
		}
		return pretty(out)
	case "list_books":
		var out struct {
			Books []map[string]any `json:"books"`
		}
		if err := c.getJSON("/api/books", &out); err != nil {
			return "", err
		}
		q := strings.ToLower(str("q"))
		if q != "" {
			filtered := out.Books[:0]
			for _, b := range out.Books {
				hay := strings.ToLower(fmt.Sprint(b["title"]) + " " + fmt.Sprint(b["author"]))
				if strings.Contains(hay, q) {
					filtered = append(filtered, b)
				}
			}
			out.Books = filtered
		}
		return pretty(out.Books)
	case "list_albums":
		params := url.Values{"size": {"60"}}
		if q := str("q"); q != "" {
			params.Set("q", q)
		}
		var out any
		if err := c.getJSON("/api/music/albums?"+params.Encode(), &out); err != nil {
			return "", err
		}
		return pretty(out)
	case "get_album":
		id := str("id")
		if id == "" {
			return "", fmt.Errorf("id is required")
		}
		var out any
		if err := c.getJSON("/api/music/album/"+url.PathEscape(id), &out); err != nil {
			return "", err
		}
		return pretty(out)
	default:
		return "", fmt.Errorf("unknown tool: %s", name)
	}
}

func pretty(v any) (string, error) {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
