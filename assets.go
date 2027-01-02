package main

import (
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"regexp"
)

// assetURLRe matches asset URLs in HTML pages, with or without an existing
// cache-busting query. The server replaces the query with a short content
// hash for every bundled asset, so a deploy can never mix old and new CSS/JS.
var assetURLRe = regexp.MustCompile(`/assets/([A-Za-z0-9._/-]+)(?:\?[^"'\s<>#]*)?`)

func assetContentHash(assets fs.FS, rel string) (string, bool) {
	data, err := fs.ReadFile(assets, rel)
	if err != nil {
		return "", false
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])[:12], true
}

// fingerprintHTML rewrites every /assets/... reference in an HTML page to a
// content-hashed URL and records the hashes for the asset cache middleware.
func fingerprintHTML(assets fs.FS, hashes map[string]string, page []byte) []byte {
	return assetURLRe.ReplaceAllFunc(page, func(match []byte) []byte {
		sub := assetURLRe.FindSubmatch(match)
		if len(sub) < 2 {
			return match
		}
		rel := string(sub[1])
		hash, ok := hashes[rel]
		if !ok {
			hash, ok = assetContentHash(assets, rel)
			if !ok {
				return match
			}
			hashes[rel] = hash
		}
		return []byte("/assets/" + rel + "?v=" + hash)
	})
}
