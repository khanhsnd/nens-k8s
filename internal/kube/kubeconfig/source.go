package kubeconfig

import (
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"

	"k8s.io/client-go/tools/clientcmd"
	"k8s.io/client-go/tools/clientcmd/api"
)

// source is one kubeconfig whose names mean something only inside it. The default
// files are a single source, because kubectl merges them; every file added in Nens
// is a source of its own, because two unrelated files both naming their cluster
// "kubernetes" must not end up sharing it.
type source struct {
	rules  *clientcmd.ClientConfigLoadingRules
	config *api.Config
	err    error
}

func open(rules *clientcmd.ClientConfigLoadingRules) *source {
	config, err := rules.Load()
	if config == nil {
		config = api.NewConfig()
	}
	return &source{rules: rules, config: config, err: err}
}

func openFile(path string) *source {
	return open(&clientcmd.ClientConfigLoadingRules{Precedence: []string{path}})
}

// openContent reads YAML as if it already sat at path, so a relative certificate
// path is looked for where the file is going to be.
func openContent(content string, path string) (*source, error) {
	config, err := clientcmd.Load([]byte(content))
	if err != nil {
		return nil, err
	}
	for _, item := range config.Contexts {
		item.LocationOfOrigin = path
	}
	for _, item := range config.Clusters {
		item.LocationOfOrigin = path
	}
	for _, item := range config.AuthInfos {
		item.LocationOfOrigin = path
	}
	if err := clientcmd.ResolveLocalPaths(config); err != nil {
		return nil, err
	}
	return &source{
		rules:  &clientcmd.ClientConfigLoadingRules{Precedence: []string{path}},
		config: config,
	}, nil
}

// entry is one context under the id Nens knows it by.
type entry struct {
	id      string
	context string
	source  *source
	// twin marks a context an earlier source already provides, server and
	// credentials alike. It is not a cluster of its own.
	twin bool
}

func (e entry) path() string { return e.source.config.Contexts[e.context].LocationOfOrigin }

func (e entry) server() string {
	if cluster := e.source.cluster(e.context); cluster != nil {
		return cluster.Server
	}
	return ""
}

func (e entry) problem() string {
	err := clientcmd.ConfirmUsable(*e.source.config, e.context)
	if err == nil {
		return ""
	}
	return strings.TrimPrefix(err.Error(), "invalid configuration: ")
}

func (s *source) cluster(context string) *api.Cluster {
	return s.config.Clusters[s.config.Contexts[context].Cluster]
}

// same reports whether two contexts reach one server with one identity.
func same(a entry, b entry) bool {
	return a.server() == b.server() && reflect.DeepEqual(a.user(), b.user())
}

func (e entry) user() api.AuthInfo {
	user := e.source.config.AuthInfos[e.source.config.Contexts[e.context].AuthInfo]
	if user == nil {
		return api.AuthInfo{}
	}
	bare := *user
	bare.LocationOfOrigin = ""
	bare.Extensions = nil
	return bare
}

// catalogue names every context of the sources. The id is the context name unless
// another file holds it, and claims — id to file, remembered from earlier runs —
// decide who holds it: an id carries an alias, a pin and saved forwards, so it must
// never pass to a different cluster because a file broke, moved or was removed.
func catalogue(sources []*source, claims map[string]string) []entry {
	entries := make([]entry, 0)
	used := make(map[string]bool)

	for _, from := range sources {
		for _, context := range slices.Sorted(maps.Keys(from.config.Contexts)) {
			item := entry{context: context, source: from}
			item.twin = slices.ContainsFunc(entries, func(other entry) bool {
				return other.context == context && !other.twin && same(other, item)
			})
			if item.twin {
				item.id = context
			} else {
				item.id = claim(item, claims, used)
				used[item.id] = true
			}
			entries = append(entries, item)
		}
	}
	return entries
}

func claim(item entry, claims map[string]string, used map[string]bool) string {
	path := item.path()
	limit := len(claims) + len(used) + 2

	for index := range limit {
		if id := candidate(item.context, path, index); claims[id] == path && !used[id] {
			return id
		}
	}
	for index := 0; ; index++ {
		id := candidate(item.context, path, index)
		if _, taken := claims[id]; !taken && !used[id] {
			return id
		}
	}
}

func candidate(context string, path string, index int) string {
	stem := strings.TrimSuffix(filepath.Base(path), filepath.Ext(path))
	switch index {
	case 0:
		return context
	case 1:
		return fmt.Sprintf("%s (%s)", context, stem)
	default:
		return fmt.Sprintf("%s (%s %d)", context, stem, index)
	}
}

func sameFile(a string, b string) bool {
	if a == b {
		return true
	}
	first, err := os.Stat(a)
	if err != nil {
		return false
	}
	second, err := os.Stat(b)
	return err == nil && os.SameFile(first, second)
}
