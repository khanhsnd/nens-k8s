package kubeconfig

import (
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"nens-k8s/internal/domain"

	"k8s.io/client-go/tools/clientcmd"
	"k8s.io/client-go/tools/clientcmd/api"
)

const importedDir = "kubeconfigs"

func (l *Loader) Files() []domain.KubeconfigFile {
	clusters := make(map[string][]string)
	for _, item := range l.entries() {
		clusters[item.path()] = append(clusters[item.path()], item.id)
	}

	files := make([]domain.KubeconfigFile, 0)
	for _, path := range clientcmd.NewDefaultClientConfigLoadingRules().Precedence {
		if _, err := os.Stat(path); err != nil {
			continue
		}
		files = append(files, l.describe(path, clusters[path], false))
	}
	for _, path := range l.settings.Kubeconfigs() {
		files = append(files, l.describe(path, clusters[path], true))
	}
	return files
}

// Inspect reports what Add would do with a file or folder without doing it.
func (l *Loader) Inspect(path string) (domain.KubeconfigPreview, error) {
	paths, skipped, err := kubeconfigsAt(path)
	if err != nil {
		return domain.KubeconfigPreview{}, err
	}

	added := make([]*source, 0, len(paths))
	for _, item := range paths {
		added = append(added, openFile(item))
	}
	return domain.KubeconfigPreview{Files: l.preview(added), Skipped: skipped}, nil
}

// InspectContent is Inspect for YAML that is not in a file yet.
func (l *Loader) InspectContent(content string) (domain.KubeconfigPreview, error) {
	_, from, err := l.pasted(content)
	if err != nil {
		return domain.KubeconfigPreview{}, err
	}
	return domain.KubeconfigPreview{Files: l.preview([]*source{from})}, nil
}

func (l *Loader) preview(added []*source) []domain.PreviewFile {
	files := make([]domain.PreviewFile, len(added))
	entries := catalogue(append(l.sources(), added...), l.claims())

	for index, from := range added {
		files[index].Clusters = make([]domain.PreviewCluster, 0)
		for _, item := range entries {
			if item.source != from {
				continue
			}
			files[index].Path = item.path()
			files[index].Clusters = append(files[index].Clusters, describeEntry(item))
		}
	}
	return files
}

func describeEntry(item entry) domain.PreviewCluster {
	cluster := domain.PreviewCluster{
		Name:    item.id,
		Context: item.context,
		Server:  item.server(),
		State:   domain.PreviewNew,
		Problem: item.problem(),
	}
	switch {
	case item.twin:
		cluster.State = domain.PreviewKnown
	case cluster.Problem != "":
		cluster.State = domain.PreviewBroken
	case item.id != item.context:
		cluster.State = domain.PreviewRenamed
	}
	return cluster
}

// Add references kubeconfigs where they live. A folder adds every file directly
// inside it that could connect, so a directory of per-cluster files is one action
// instead of one per file.
func (l *Loader) Add(paths ...string) ([]domain.KubeconfigFile, error) {
	added := make([]string, 0, len(paths))
	for _, path := range paths {
		found, _, err := kubeconfigsAt(path)
		if err != nil {
			return nil, err
		}

		var problem error
		before := len(added)
		for _, item := range found {
			if err := usable(openFile(item)); err != nil {
				problem = err
				continue
			}
			added = append(added, item)
		}
		if len(added) == before {
			return nil, problem
		}
	}
	return l.trackAll(added)
}

// kubeconfigsAt resolves what the user typed or picked to files that parse. A
// folder keeps only those — it holds notes, certificates and caches next to the
// configs, and refusing the whole folder over one of them would make the feature
// useless — and counts the rest.
func kubeconfigsAt(path string) ([]string, int, error) {
	absolute, err := expand(path)
	if err != nil {
		return nil, 0, err
	}
	info, err := os.Stat(absolute)
	if err != nil {
		return nil, 0, err
	}
	if !info.IsDir() {
		if _, err := load(clientcmd.LoadFromFile(absolute)); err != nil {
			return nil, 0, err
		}
		return []string{absolute}, 0, nil
	}

	entries, err := os.ReadDir(absolute)
	if err != nil {
		return nil, 0, err
	}
	paths, skipped := make([]string, 0, len(entries)), 0
	for _, item := range entries {
		if item.IsDir() {
			continue
		}
		file := filepath.Join(absolute, item.Name())
		if _, err := load(clientcmd.LoadFromFile(file)); err != nil {
			skipped++
			continue
		}
		paths = append(paths, file)
	}
	if len(paths) == 0 {
		return nil, 0, fmt.Errorf("no kubeconfig in %s", absolute)
	}
	return paths, skipped, nil
}

// usable is an error only when none of the contexts could connect: a file with one
// stale context among good ones is still worth having.
func usable(from *source) error {
	problems := make([]string, 0)
	for _, context := range slices.Sorted(maps.Keys(from.config.Contexts)) {
		problem := entry{context: context, source: from}.problem()
		if problem == "" {
			return nil
		}
		problems = append(problems, problem)
	}
	return errors.New(strings.Join(problems, "\n"))
}

func (l *Loader) Import(content string) (domain.KubeconfigFile, error) {
	path, from, err := l.pasted(content)
	if err != nil {
		return domain.KubeconfigFile{}, err
	}
	if err := usable(from); err != nil {
		return domain.KubeconfigFile{}, err
	}

	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return domain.KubeconfigFile{}, err
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		return domain.KubeconfigFile{}, err
	}

	files, err := l.trackAll([]string{path})
	if err != nil {
		return domain.KubeconfigFile{}, err
	}
	return files[0], nil
}

// pasted reads YAML and picks the file it would be written to.
func (l *Loader) pasted(content string) (string, *source, error) {
	config, err := load(clientcmd.Load([]byte(content)))
	if err != nil {
		return "", nil, err
	}
	dir, err := l.importDir()
	if err != nil {
		return "", nil, err
	}
	path := freePath(dir, slug(preferredName(config)))
	from, err := openContent(content, path)
	return path, from, err
}

// Remove forgets a source, along with the names given to its clusters: the next
// file to use one of those context names is a different cluster.
func (l *Loader) Remove(path string) error {
	paths := l.settings.Kubeconfigs()
	kept := slices.DeleteFunc(paths, func(item string) bool { return item == path })
	if len(kept) == len(paths) {
		return fmt.Errorf("%s was not added through Nens", path)
	}

	claims, aliases := l.claims(), l.settings.ClusterNames()
	if err := l.settings.SetKubeconfigs(kept); err != nil {
		return err
	}
	for id, owner := range claims {
		if owner != path || aliases[id] == "" {
			continue
		}
		if err := l.settings.SetClusterName(id, ""); err != nil {
			return err
		}
	}

	if l.imported(path) {
		return os.Remove(path)
	}
	return nil
}

// trackAll saves the whole batch in one settings write — a folder of twenty
// files should not rewrite settings.json twenty times. A file that is already
// read, by default or because it was added before, is left as it is.
func (l *Loader) trackAll(paths []string) ([]domain.KubeconfigFile, error) {
	tracked := l.settings.Kubeconfigs()
	defaults := clientcmd.NewDefaultClientConfigLoadingRules().Precedence

	listed := func(path string) bool {
		known := func(item string) bool { return sameFile(item, path) }
		return slices.ContainsFunc(tracked, known) || slices.ContainsFunc(defaults, known)
	}
	for _, path := range paths {
		if !listed(path) {
			tracked = append(tracked, path)
		}
	}
	if err := l.settings.SetKubeconfigs(tracked); err != nil {
		return nil, err
	}

	files := slices.DeleteFunc(l.Files(), func(file domain.KubeconfigFile) bool {
		return !slices.ContainsFunc(paths, func(path string) bool { return sameFile(path, file.Path) })
	})
	return files, nil
}

func (l *Loader) describe(path string, clusters []string, removable bool) domain.KubeconfigFile {
	file := domain.KubeconfigFile{
		Path:      path,
		Clusters:  append([]string{}, clusters...),
		Removable: removable,
		Imported:  removable && l.imported(path),
	}

	config, err := clientcmd.LoadFromFile(path)
	if err != nil {
		file.Error = err.Error()
		return file
	}
	file.Contexts = len(config.Contexts)
	return file
}

func (l *Loader) importDir() (string, error) {
	dir, err := l.settings.Dir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, importedDir), nil
}

func (l *Loader) imported(path string) bool {
	dir, err := l.importDir()
	if err != nil {
		return false
	}
	relative, err := filepath.Rel(dir, path)
	return err == nil && !strings.HasPrefix(relative, "..")
}

func load(config *api.Config, err error) (*api.Config, error) {
	if err != nil {
		return nil, err
	}
	if len(config.Contexts) == 0 {
		return nil, errors.New("this kubeconfig has no contexts")
	}
	return config, nil
}

func expand(path string) (string, error) {
	// Windows' "Copy as path" wraps the path in quotes.
	path = strings.TrimSpace(strings.Trim(strings.TrimSpace(path), `"'`))
	if path == "" {
		return "", errors.New("no path given")
	}

	if after, found := strings.CutPrefix(path, "~"); found {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		path = filepath.Join(home, after)
	}
	return filepath.Abs(path)
}

func preferredName(config *api.Config) string {
	if config.CurrentContext != "" {
		return config.CurrentContext
	}
	return slices.Sorted(maps.Keys(config.Contexts))[0]
}

func slug(name string) string {
	cleaned := strings.Map(func(r rune) rune {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '-', r == '_':
			return r
		case r >= 'A' && r <= 'Z':
			return r + ('a' - 'A')
		default:
			return '-'
		}
	}, name)

	if cleaned = strings.Trim(cleaned, "-"); cleaned == "" {
		return "kubeconfig"
	}
	return cleaned
}

func freePath(dir, name string) string {
	path := filepath.Join(dir, name+".yaml")
	for index := 2; ; index++ {
		if _, err := os.Stat(path); errors.Is(err, os.ErrNotExist) {
			return path
		}
		path = filepath.Join(dir, fmt.Sprintf("%s-%d.yaml", name, index))
	}
}
