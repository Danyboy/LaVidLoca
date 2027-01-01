package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHandleRPC(t *testing.T) {
	c := newClient("http://example.invalid", "admin", "pass")

	resp, ok := handle(c, rpcRequest{JSONRPC: "2.0", ID: json.RawMessage(`1`), Method: "initialize"})
	if !ok || resp.Error != nil {
		t.Fatalf("initialize = %#v, %v", resp, ok)
	}
	result := resp.Result.(map[string]any)
	if result["protocolVersion"] != "2024-11-05" {
		t.Fatalf("default protocol = %v", result["protocolVersion"])
	}
	resp, _ = handle(c, rpcRequest{ID: json.RawMessage(`2`), Method: "initialize", Params: json.RawMessage(`{"protocolVersion":"2025-01-01"}`)})
	if resp.Result.(map[string]any)["protocolVersion"] != "2025-01-01" {
		t.Fatalf("requested protocol = %#v", resp.Result)
	}
	if _, ok := handle(c, rpcRequest{Method: "notifications/initialized"}); ok {
		t.Fatal("notification should not produce a response")
	}
	resp, _ = handle(c, rpcRequest{ID: json.RawMessage(`3`), Method: "ping"})
	if resp.Error != nil {
		t.Fatalf("ping = %#v", resp)
	}
	resp, _ = handle(c, rpcRequest{ID: json.RawMessage(`4`), Method: "tools/list"})
	toolList := resp.Result.(map[string]any)["tools"].([]tool)
	if len(toolList) != 7 {
		t.Fatalf("tool count = %d", len(toolList))
	}
	resp, _ = handle(c, rpcRequest{ID: json.RawMessage(`5`), Method: "unknown"})
	if resp.Error == nil || resp.Error.Code != -32601 {
		t.Fatalf("unknown method = %#v", resp)
	}
	resp, _ = handle(c, rpcRequest{ID: json.RawMessage(`6`), Method: "tools/call", Params: json.RawMessage(`not-json`)})
	if resp.Error == nil || resp.Error.Code != -32602 {
		t.Fatalf("bad params = %#v", resp)
	}
	resp, _ = handle(c, rpcRequest{ID: json.RawMessage(`7`), Method: "tools/call", Params: json.RawMessage(`{"name":"unknown","arguments":{}}`)})
	res := resp.Result.(map[string]any)
	if res["isError"] != true {
		t.Fatalf("unknown tool = %#v", res)
	}
}

func TestClientAndCallTools(t *testing.T) {
	var lastAuth bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/login":
			if err := r.ParseForm(); err != nil {
				t.Errorf("parse login form: %v", err)
			}
			if r.FormValue("user") != "admin" || r.FormValue("password") != "pass" {
				http.Error(w, "bad login", http.StatusUnauthorized)
				return
			}
			http.SetCookie(w, &http.Cookie{Name: "life_session", Value: "ok", Path: "/"})
			w.WriteHeader(http.StatusOK)
		case "/healthz":
			lastAuth = len(r.Cookies()) == 1 && r.Cookies()[0].Value == "ok"
			_, _ = io.WriteString(w, `{"ok":true}`)
		case "/api/day/2020-01-02":
			_, _ = io.WriteString(w, `{"date":"2020-01-02"}`)
		case "/api/period":
			if r.URL.Query().Get("from") == "both" {
				http.Error(w, "nope", http.StatusInternalServerError)
				return
			}
			_, _ = io.WriteString(w, `{"from":"2020-01-01","to":"2020-01-02","days":[]}`)
		case "/api/search":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"q": r.URL.Query().Get("q"), "kind": r.URL.Query().Get("kind"), "limit": r.URL.Query().Get("limit"),
			})
		case "/api/books":
			_, _ = io.WriteString(w, `{"books":[{"title":"Alpha","author":"One"},{"title":"Beta","author":"Two"}]}`)
		case "/api/music/albums":
			_, _ = io.WriteString(w, `{"albums":[{"id":"a1","name":"Album"}],"q":"`+r.URL.Query().Get("q")+`"}`)
		case "/api/music/album/a1":
			_, _ = io.WriteString(w, `{"album":{"id":"a1"},"tracks":[]}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	c := newClient(server.URL+"/", "admin", "pass")
	text, err := callTool(c, "get_health", nil)
	if err != nil || !strings.Contains(text, `"ok": true`) || !lastAuth {
		t.Fatalf("health = %q, %v auth=%v", text, err, lastAuth)
	}
	text, err = callTool(c, "get_day", json.RawMessage(`{"date":"2020-01-02"}`))
	if err != nil || !strings.Contains(text, "2020-01-02") {
		t.Fatalf("day = %q, %v", text, err)
	}
	if _, err := callTool(c, "get_day", nil); err == nil {
		t.Fatal("missing date should error")
	}
	text, err = callTool(c, "get_period", json.RawMessage(`{"from":"2020-01-01","to":"2020-01-02"}`))
	if err != nil || !strings.Contains(text, `"from": "2020-01-01"`) {
		t.Fatalf("period = %q, %v", text, err)
	}
	if _, err := callTool(c, "get_period", nil); err == nil {
		t.Fatal("missing range should error")
	}
	if _, err := callTool(c, "get_period", json.RawMessage(`{"from":"both","to":"x"}`)); err == nil {
		t.Fatal("upstream error should propagate")
	}
	text, err = callTool(c, "search_archive", json.RawMessage(`{"q":"pushkin","kind":"notes"}`))
	if err != nil || !strings.Contains(text, `"q": "pushkin"`) || !strings.Contains(text, `"limit": "80"`) {
		t.Fatalf("search = %q, %v", text, err)
	}
	text, err = callTool(c, "search_archive", json.RawMessage(`{"q":"pushkin","limit":5}`))
	if err != nil || !strings.Contains(text, `"limit": "5"`) {
		t.Fatalf("search limit = %q, %v", text, err)
	}
	if _, err := callTool(c, "search_archive", nil); err == nil {
		t.Fatal("missing query should error")
	}
	text, err = callTool(c, "list_books", json.RawMessage(`{"q":"alpha"}`))
	if err != nil || !strings.Contains(text, "Alpha") || strings.Contains(text, "Beta") {
		t.Fatalf("filtered books = %q, %v", text, err)
	}
	text, err = callTool(c, "list_books", nil)
	if err != nil || !strings.Contains(text, "Alpha") || !strings.Contains(text, "Beta") {
		t.Fatalf("all books = %q, %v", text, err)
	}
	text, err = callTool(c, "list_albums", json.RawMessage(`{"q":"rock"}`))
	if err != nil || !strings.Contains(text, `"q": "rock"`) {
		t.Fatalf("albums = %q, %v", text, err)
	}
	text, err = callTool(c, "get_album", json.RawMessage(`{"id":"a1"}`))
	if err != nil || !strings.Contains(text, `"id": "a1"`) {
		t.Fatalf("album = %q, %v", text, err)
	}
	if _, err := callTool(c, "get_album", nil); err == nil {
		t.Fatal("missing album id should error")
	}
	if _, err := callTool(c, "unknown_tool", nil); err == nil {
		t.Fatal("unknown tool should error")
	}
	if _, err := callTool(c, "get_health", json.RawMessage(`{`)); err == nil {
		t.Fatal("bad arguments should error")
	}
}

func TestClientLoginFailuresAndPretty(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "denied", http.StatusUnauthorized)
	}))
	defer server.Close()
	c := newClient(server.URL, "admin", "wrong")
	if err := c.login(); err == nil {
		t.Fatal("failed login should error")
	}
	var out any
	if err := c.getJSON("/healthz", &out); err == nil {
		t.Fatal("getJSON should propagate login error")
	}

	if got, err := pretty(map[string]int{"a": 1}); err != nil || !strings.Contains(got, "\n") {
		t.Fatalf("pretty = %q, %v", got, err)
	}
	if _, err := pretty(func() {}); err == nil {
		t.Fatal("unmarshalable value should fail")
	}
	t.Setenv("LIFE_MCP_TEST", "")
	if got := envOr("LIFE_MCP_TEST", "fallback"); got != "fallback" {
		t.Fatalf("envOr fallback = %q", got)
	}
	t.Setenv("LIFE_MCP_TEST", "value")
	if got := envOr("LIFE_MCP_TEST", "fallback"); got != "value" {
		t.Fatalf("envOr = %q", got)
	}
}
