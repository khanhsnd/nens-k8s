package kubeconfig

import (
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"nens-k8s/internal/domain"
)

// kubeadm names every cluster "kubernetes" and every user "kubernetes-admin", so
// these differ only in where they point and what they sign in with.
func kubeadm(context string, server string, token string) string {
	return fmt.Sprintf(`apiVersion: v1
kind: Config
clusters:
  - name: kubernetes
    cluster:
      server: %s
contexts:
  - name: %s
    context:
      cluster: kubernetes
      user: kubernetes-admin
users:
  - name: kubernetes-admin
    user:
      token: %s
`, server, context, token)
}

func writeConfig(t *testing.T, name string, content string) string {
	t.Helper()

	path := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func add(t *testing.T, loader *Loader, paths ...string) {
	t.Helper()

	if _, err := loader.Add(paths...); err != nil {
		t.Fatal(err)
	}
}

func servers(t *testing.T, loader *Loader) map[string]string {
	t.Helper()

	clusters, err := loader.Clusters()
	if err != nil {
		t.Fatal(err)
	}
	found := make(map[string]string, len(clusters))
	for _, cluster := range clusters {
		found[cluster.ID] = cluster.Server
	}
	return found
}

func TestEachFileResolvesItsOwnClusterAndUser(t *testing.T) {
	loader, _ := newLoader(t)
	add(t, loader,
		writeConfig(t, "prod.yaml", kubeadm("prod", "https://prod:6443", "PROD")),
		writeConfig(t, "dev.yaml", kubeadm("dev", "https://dev:6443", "DEV")))

	for id, want := range map[string][2]string{
		"prod": {"https://prod:6443", "PROD"},
		"dev":  {"https://dev:6443", "DEV"},
	} {
		if got := servers(t, loader)[id]; got != want[0] {
			t.Errorf("%s is listed at %q, want %q", id, got, want[0])
		}
		config, err := loader.RESTConfig(id)
		if err != nil {
			t.Fatal(err)
		}
		if config.Host != want[0] || config.BearerToken != want[1] {
			t.Errorf("%s connects to %q as %q, want %v", id, config.Host, config.BearerToken, want)
		}
	}
}

func TestASharedContextNameKeepsBothClusters(t *testing.T) {
	loader, _ := newLoader(t)
	add(t, loader,
		writeConfig(t, "prod.yaml", kubeadm("admin@kubernetes", "https://prod:6443", "PROD")),
		writeConfig(t, "dev.yaml", kubeadm("admin@kubernetes", "https://dev:6443", "DEV")))

	got := servers(t, loader)
	if len(got) != 2 || got["admin@kubernetes"] != "https://prod:6443" || got["admin@kubernetes (dev)"] != "https://dev:6443" {
		t.Fatalf("clusters = %v", got)
	}

	config, err := loader.RESTConfig("admin@kubernetes (dev)")
	if err != nil {
		t.Fatal(err)
	}
	if config.Host != "https://dev:6443" || config.BearerToken != "DEV" {
		t.Errorf("connects to %q as %q", config.Host, config.BearerToken)
	}

	exported := filepath.Join(t.TempDir(), "shell.yaml")
	if err := loader.ExportContext("admin@kubernetes (dev)", exported); err != nil {
		t.Fatal(err)
	}
	if raw, _ := os.ReadFile(exported); !strings.Contains(string(raw), "https://dev:6443") || strings.Contains(string(raw), "PROD") {
		t.Errorf("the shell was handed the wrong cluster:\n%s", raw)
	}
}

func TestTheSameClusterTwiceIsListedOnce(t *testing.T) {
	loader, _ := newLoader(t)
	content := kubeadm("prod", "https://prod:6443", "PROD")
	add(t, loader, writeConfig(t, "a.yaml", content), writeConfig(t, "b.yaml", content))

	if got := servers(t, loader); len(got) != 1 {
		t.Errorf("clusters = %v, want one", got)
	}
}

func TestABrokenFileLeavesTheOthersListed(t *testing.T) {
	loader, _ := newLoader(t)
	broken := writeConfig(t, "broken.yaml", kubeadm("dev", "https://dev:6443", "DEV"))
	add(t, loader, writeConfig(t, "prod.yaml", kubeadm("prod", "https://prod:6443", "PROD")), broken)
	if err := os.WriteFile(broken, []byte("}broken{"), 0o600); err != nil {
		t.Fatal(err)
	}

	if got := servers(t, loader); len(got) != 1 || got["prod"] == "" {
		t.Fatalf("clusters = %v, want just prod", got)
	}
	files := loader.Files()
	if last := files[len(files)-1]; last.Error == "" || !last.Removable {
		t.Errorf("the broken file has to say so and be removable: %+v", last)
	}
	if err := loader.Remove(broken); err != nil {
		t.Errorf("the broken file could not be removed: %v", err)
	}
}

// An alias is keyed by id. If prod's file goes away and dev slid into its id, dev
// would be shown under prod's name — or the other way round.
func TestAnIdNeverMovesToAnotherFile(t *testing.T) {
	loader, _ := newLoader(t)
	first := writeConfig(t, "first.yaml", kubeadm("admin", "https://dev:6443", "DEV"))
	add(t, loader, first, writeConfig(t, "second.yaml", kubeadm("admin", "https://prod:6443", "PROD")))
	servers(t, loader)
	if err := loader.Rename("admin", "Development"); err != nil {
		t.Fatal(err)
	}

	if err := os.WriteFile(first, []byte("}broken{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := servers(t, loader); len(got) != 1 || got["admin (second)"] != "https://prod:6443" {
		t.Errorf("with the first file broken, clusters = %v", got)
	}

	if err := loader.Remove(first); err != nil {
		t.Fatal(err)
	}
	if got := servers(t, loader); len(got) != 1 || got["admin (second)"] != "https://prod:6443" {
		t.Errorf("with the first file removed, clusters = %v", got)
	}
	if aliases := loader.settings.ClusterNames(); aliases["admin"] != "" {
		t.Errorf("the removed cluster left its alias behind: %v", aliases)
	}
}

func TestAddAcceptsAPathInQuotes(t *testing.T) {
	loader, _ := newLoader(t)
	path := writeConfig(t, "prod.yaml", sample)

	add(t, loader, `"`+path+`"`)
	if got := loader.Files(); got[len(got)-1].Path != path {
		t.Errorf("tracked %+v, want %s", got, path)
	}
}

func TestAFileAlreadyLoadedByDefaultIsNotTrackedAgain(t *testing.T) {
	loader, store := newLoader(t)
	path := os.Getenv("KUBECONFIG")
	if err := os.WriteFile(path, []byte(sample), 0o600); err != nil {
		t.Fatal(err)
	}

	add(t, loader, path)
	if len(store.paths) != 0 {
		t.Errorf("settings track %v", store.paths)
	}
}

const missingCA = `apiVersion: v1
kind: Config
clusters:
  - name: lab
    cluster:
      server: https://lab:6443
      certificate-authority: ca.crt
contexts:
  - name: lab
    context:
      cluster: lab
      user: lab
users:
  - name: lab
    user:
      token: secret
`

func TestAConfigThatCannotConnectIsRejected(t *testing.T) {
	loader, store := newLoader(t)
	dangling := "apiVersion: v1\nkind: Config\ncontexts:\n  - name: x\n    context: {cluster: none, user: none}\n"

	for name, content := range map[string]string{"dangling": dangling, "missing ca": missingCA} {
		if _, err := loader.Import(content); err == nil {
			t.Errorf("%s: pasting it should fail", name)
		}
		if _, err := loader.Add(writeConfig(t, "bad.yaml", content)); err == nil {
			t.Errorf("%s: adding it should fail", name)
		}
	}
	if len(store.paths) != 0 {
		t.Errorf("settings track %v", store.paths)
	}
}

func states(preview domain.KubeconfigPreview) map[string]domain.PreviewState {
	found := make(map[string]domain.PreviewState)
	for _, file := range preview.Files {
		for _, cluster := range file.Clusters {
			found[cluster.Name] = cluster.State
		}
	}
	return found
}

func TestInspectSaysWhatAddingWouldDo(t *testing.T) {
	loader, store := newLoader(t)
	add(t, loader, writeConfig(t, "prod.yaml", kubeadm("admin", "https://prod:6443", "PROD")))

	dir := t.TempDir()
	for name, content := range map[string]string{
		"again.yaml": kubeadm("admin", "https://prod:6443", "PROD"),
		"dev.yaml":   kubeadm("admin", "https://dev:6443", "DEV"),
		"lab.yaml":   missingCA,
		"new.yaml":   kubeadm("fresh", "https://fresh:6443", "FRESH"),
		"notes.txt":  "}not yaml{",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	preview, err := loader.Inspect(dir)
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]domain.PreviewState{
		"admin":       domain.PreviewKnown,
		"admin (dev)": domain.PreviewRenamed,
		"lab":         domain.PreviewBroken,
		"fresh":       domain.PreviewNew,
	}
	got := states(preview)
	for name, state := range want {
		if got[name] != state {
			t.Errorf("%s is %q, want %q (all: %v)", name, got[name], state, got)
		}
	}
	if preview.Skipped != 1 {
		t.Errorf("skipped = %d, want 1", preview.Skipped)
	}
	if len(store.paths) != 1 {
		t.Errorf("looking must not add: %v", store.paths)
	}
}

func TestInspectContentReadsAPasteWithoutWritingIt(t *testing.T) {
	loader, store := newLoader(t)

	preview, err := loader.InspectContent(sample)
	if err != nil {
		t.Fatal(err)
	}
	if states(preview)["Paste Me"] != domain.PreviewNew {
		t.Errorf("preview = %+v", preview)
	}
	if entries, _ := os.ReadDir(store.dir); len(entries) != 0 || len(store.paths) != 0 {
		t.Error("a preview must not leave anything behind")
	}
	if _, err := loader.InspectContent("}not yaml{"); err == nil {
		t.Error("garbage should be rejected")
	}
}

func TestFilesNameTheirClustersAndWhetherTheyAreCopies(t *testing.T) {
	loader, _ := newLoader(t)
	add(t, loader, writeConfig(t, "prod.yaml", kubeadm("admin", "https://prod:6443", "PROD")))
	if _, err := loader.Import(kubeadm("admin", "https://dev:6443", "DEV")); err != nil {
		t.Fatal(err)
	}

	files := loader.Files()
	added, pasted := files[len(files)-2], files[len(files)-1]
	if !slices.Equal(added.Clusters, []string{"admin"}) || added.Imported {
		t.Errorf("added = %+v", added)
	}
	if !slices.Equal(pasted.Clusters, []string{"admin (admin)"}) || !pasted.Imported {
		t.Errorf("pasted = %+v", pasted)
	}
}
