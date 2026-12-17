package kubeconfig

import (
	"cmp"
	"fmt"
	"log/slog"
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

func (l *Loader) rules() *clientcmd.ClientConfigLoadingRules {
	rules := clientcmd.NewDefaultClientConfigLoadingRules()
	rules.Precedence = append(rules.Precedence, l.settings.Kubeconfigs()...)
	return rules
}

func (l *Loader) Clusters() ([]domain.Cluster, error) {
	cfg, err := l.rules().Load()
	if err != nil {
		return nil, err
	}

	aliases := l.settings.ClusterNames()
	clusters := make([]domain.Cluster, 0, len(cfg.Contexts))
	for name, kctx := range cfg.Contexts {
		cluster := domain.Cluster{
			ID:        name,
			Name:      cmp.Or(aliases[name], name),
			Context:   name,
			User:      kctx.AuthInfo,
			Namespace: kctx.Namespace,
			Phase:     domain.PhaseDisconnected,
		}
		if cluster.Namespace == "" {
			cluster.Namespace = "default"
		}
		if entry, ok := cfg.Clusters[kctx.Cluster]; ok {
			cluster.Server = entry.Server
		}
		clusters = append(clusters, cluster)
	}

	sort.Slice(clusters, func(i, j int) bool { return clusters[i].Name < clusters[j].Name })
	return clusters, nil
}

func (l *Loader) Rename(id string, name string) error {
	return l.settings.SetClusterName(id, strings.TrimSpace(name))
}

func (l *Loader) RESTConfig(contextName string) (*rest.Config, error) {
	cfg, err := clientcmd.NewNonInteractiveDeferredLoadingClientConfig(
		l.rules(),
		&clientcmd.ConfigOverrides{CurrentContext: contextName},
	).ClientConfig()
	if err != nil {
		return nil, err
	}

	cfg.QPS = defaultQPS
	cfg.Burst = defaultBurst
	cfg.UserAgent = "nens-k8s"
	relaxInteractive(cfg, contextName)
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

// ExportContext writes a kubeconfig holding only contextName, selected as the
// current context. Minified rather than copied whole: a shell opened for one
// cluster must not be one `kubectl config use-context` away from another, and
// the user's own files are never rewritten.
func (l *Loader) ExportContext(contextName string, path string) error {
	cfg, err := l.rules().Load()
	if err != nil {
		return err
	}
	if _, ok := cfg.Contexts[contextName]; !ok {
		return fmt.Errorf("context %q is not in any kubeconfig", contextName)
	}

	cfg.CurrentContext = contextName
	if err := clientcmdapi.MinifyConfig(cfg); err != nil {
		return err
	}
	return clientcmd.WriteToFile(*cfg, path)
}
