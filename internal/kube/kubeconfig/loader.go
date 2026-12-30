package kubeconfig

import (
	"cmp"
	"fmt"
	"log/slog"
	"maps"
	"slices"
	"sort"
	"strings"

	"nens-k8s/internal/domain"

	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
	clientcmdapi "k8s.io/client-go/tools/clientcmd/api"
)

const (
	defaultQPS   = 50
	defaultBurst = 100
)

type Loader struct {
	settings domain.SettingsStore
}

func NewLoader(settings domain.SettingsStore) *Loader {
	return &Loader{settings: settings}
}

// sources is rebuilt per call, so a file added or edited shows up on the next one.
func (l *Loader) sources() []*source {
	sources := []*source{open(clientcmd.NewDefaultClientConfigLoadingRules())}
	for _, path := range l.settings.Kubeconfigs() {
		sources = append(sources, openFile(path))
	}
	return sources
}

// claims are the remembered owners of each id, less those whose file is gone from
// the list. A listed file that cannot be read keeps its ids.
func (l *Loader) claims() map[string]string {
	listed := append(clientcmd.NewDefaultClientConfigLoadingRules().Precedence, l.settings.Kubeconfigs()...)

	claims := l.settings.ClusterSources()
	maps.DeleteFunc(claims, func(_ string, path string) bool { return !slices.Contains(listed, path) })
	if claims == nil {
		claims = make(map[string]string)
	}
	return claims
}

func (l *Loader) entries() []entry {
	return slices.DeleteFunc(catalogue(l.sources(), l.claims()), func(item entry) bool { return item.twin })
}

func (l *Loader) find(id string) (entry, error) {
	for _, item := range l.entries() {
		if item.id == id {
			return item, nil
		}
	}
	return entry{}, fmt.Errorf("%q is not in any kubeconfig", id)
}

// Clusters lists what can be read. A file that cannot is reported by Files, where
// it can also be removed — one bad file must not hide every other cluster.
func (l *Loader) Clusters() ([]domain.Cluster, error) {
	sources := l.sources()
	for _, from := range sources {
		if from.err != nil {
			slog.Warn("kubeconfig skipped", "error", from.err)
		}
	}

	claims := l.claims()
	aliases := l.settings.ClusterNames()
	clusters := make([]domain.Cluster, 0)
	for _, item := range catalogue(sources, claims) {
		if item.twin {
			continue
		}
		claims[item.id] = item.path()

		context := item.source.config.Contexts[item.context]
		clusters = append(clusters, domain.Cluster{
			ID:        item.id,
			Name:      cmp.Or(aliases[item.id], item.id),
			Context:   item.context,
			Source:    item.path(),
			Server:    item.server(),
			User:      context.AuthInfo,
			Namespace: cmp.Or(context.Namespace, "default"),
			Phase:     domain.PhaseDisconnected,
		})
	}
	l.remember(claims)

	sort.Slice(clusters, func(i, j int) bool { return clusters[i].Name < clusters[j].Name })
	return clusters, nil
}

func (l *Loader) remember(claims map[string]string) {
	if maps.Equal(claims, l.settings.ClusterSources()) {
		return
	}
	if err := l.settings.SetClusterSources(claims); err != nil {
		slog.Warn("cluster ids not remembered", "error", err)
	}
}

func (l *Loader) Rename(id string, name string) error {
	return l.settings.SetClusterName(id, strings.TrimSpace(name))
}

func (l *Loader) RESTConfig(id string) (*rest.Config, error) {
	item, err := l.find(id)
	if err != nil {
		return nil, err
	}

	cfg, err := clientcmd.NewNonInteractiveClientConfig(
		*item.source.config, item.context, &clientcmd.ConfigOverrides{}, item.source.rules,
	).ClientConfig()
	if err != nil {
		return nil, err
	}

	cfg.QPS = defaultQPS
	cfg.Burst = defaultBurst
	cfg.UserAgent = "nens-k8s"
	relaxInteractive(cfg, item.context)
	return cfg, nil
}

/*
Lets a credential plugin declared `interactiveMode: Always` run anyway.

client-go reads that mode as "this plugin must be given a terminal", checks whether
stdin is one, and refuses before running anything when it is not — which in a
windowed app it never is. But the plugins that ask for it, kubelogin above all, do
not actually want the terminal: they open a browser and wait for the redirect. The
mode is there to stop a plugin *prompting into nowhere*, and downgrading to
`IfAvailable` keeps exactly that guarantee — client-go still withholds stdin — while
letting the browser flow reach the point where it can succeed.

A plugin that genuinely needs to read from a terminal now fails when it tries,
rather than before it starts, and `cluster.Explain` turns that into instructions.
*/
func relaxInteractive(cfg *rest.Config, contextName string) {
	if cfg.ExecProvider == nil || cfg.ExecProvider.InteractiveMode != clientcmdapi.AlwaysExecInteractiveMode {
		return
	}

	cfg.ExecProvider.InteractiveMode = clientcmdapi.IfAvailableExecInteractiveMode
	slog.Info("credential plugin asked for a terminal; running it without one",
		"context", contextName, "command", cfg.ExecProvider.Command)
}

// ExportContext writes a kubeconfig holding only the cluster's context, selected
// as the current one. Minified rather than copied whole: a shell opened for one
// cluster must not be one `kubectl config use-context` away from another, and
// the user's own files are never rewritten.
func (l *Loader) ExportContext(id string, path string) error {
	item, err := l.find(id)
	if err != nil {
		return err
	}

	cfg := item.source.config
	cfg.CurrentContext = item.context
	if err := clientcmdapi.MinifyConfig(cfg); err != nil {
		return err
	}
	return clientcmd.WriteToFile(*cfg, path)
}
