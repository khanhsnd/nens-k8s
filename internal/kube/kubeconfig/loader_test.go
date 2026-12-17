package kubeconfig

import (
	"path/filepath"
	"strings"
	"testing"

	"k8s.io/client-go/tools/clientcmd"
	clientcmdapi "k8s.io/client-go/tools/clientcmd/api"
)

func clusterNamed(t *testing.T, loader *Loader, id string) string {
	t.Helper()

	clusters, err := loader.Clusters()
	if err != nil {
		t.Fatal(err)
	}
	for _, cluster := range clusters {
		if cluster.ID == id {
			if cluster.Context != id {
				t.Errorf("context = %q, want %q", cluster.Context, id)
			}
			return cluster.Name
		}
	}

	t.Fatalf("context %q missing from %+v", id, clusters)
	return ""
}

func TestRenameAliasesTheContextName(t *testing.T) {
	loader, _ := newLoader(t)

	if _, err := loader.Import(sample); err != nil {
		t.Fatal(err)
	}
	if name := clusterNamed(t, loader, "Paste Me"); name != "Paste Me" {
		t.Fatalf("name = %q, want the context name", name)
	}

	if err := loader.Rename("Paste Me", "  Production  "); err != nil {
		t.Fatal(err)
	}
	if name := clusterNamed(t, loader, "Paste Me"); name != "Production" {
		t.Errorf("name = %q, want Production", name)
	}

	if err := loader.Rename("Paste Me", "   "); err != nil {
		t.Fatal(err)
	}
	if name := clusterNamed(t, loader, "Paste Me"); name != "Paste Me" {
		t.Errorf("name = %q, want the context name back", name)
	}
}

const execContext = `apiVersion: v1
kind: Config
current-context: Needs Login
clusters:
  - name: oidc
    cluster:
      server: https://127.0.0.1:6443
contexts:
  - name: Needs Login
    context:
      cluster: oidc
      user: oidc
users:
  - name: oidc
    user:
      exec:
        apiVersion: client.authentication.k8s.io/v1beta1
        command: kubelogin
        args: ["get-token"]
        interactiveMode: Always
`

func TestRESTConfigRunsAnAlwaysInteractivePluginWithoutATerminal(t *testing.T) {
	loader, _ := newLoader(t)

	if _, err := loader.Import(execContext); err != nil {
		t.Fatal(err)
	}

	cfg, err := loader.RESTConfig("Needs Login")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ExecProvider == nil {
		t.Fatal("no exec provider on the config")
	}
	// Left at Always, client-go refuses before running the plugin, because a
	// windowed app never has a terminal on stdin.
	if got := cfg.ExecProvider.InteractiveMode; got != clientcmdapi.IfAvailableExecInteractiveMode {
		t.Fatalf("interactive mode = %q, want IfAvailable", got)
	}
	if cfg.ExecProvider.Command != "kubelogin" {
		t.Errorf("command = %q, want it left alone", cfg.ExecProvider.Command)
	}
}

func TestRESTConfigLeavesOtherInteractiveModesAlone(t *testing.T) {
	loader, _ := newLoader(t)

	never := strings.Replace(execContext, "interactiveMode: Always", "interactiveMode: Never", 1)
	if _, err := loader.Import(never); err != nil {
		t.Fatal(err)
	}

	cfg, err := loader.RESTConfig("Needs Login")
	if err != nil {
		t.Fatal(err)
	}
	if got := cfg.ExecProvider.InteractiveMode; got != clientcmdapi.NeverExecInteractiveMode {
		t.Fatalf("interactive mode = %q, want Never", got)
	}
}

func TestExportContextWritesOnlyThatContext(t *testing.T) {
	loader, _ := newLoader(t)

	if _, err := loader.Import(sample); err != nil {
		t.Fatal(err)
	}
	if _, err := loader.Import(execContext); err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(t.TempDir(), "shell.yaml")
	if err := loader.ExportContext("Needs Login", path); err != nil {
		t.Fatal(err)
	}

	cfg, err := clientcmd.LoadFromFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.CurrentContext != "Needs Login" {
		t.Errorf("current-context = %q", cfg.CurrentContext)
	}
	if len(cfg.Contexts) != 1 || len(cfg.Clusters) != 1 || len(cfg.AuthInfos) != 1 {
		t.Errorf("export kept other entries: %d contexts, %d clusters, %d users",
			len(cfg.Contexts), len(cfg.Clusters), len(cfg.AuthInfos))
	}

	if err := loader.ExportContext("missing", path); err == nil {
		t.Error("exported a context that does not exist")
	}
}
