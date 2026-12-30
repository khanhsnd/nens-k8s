package domain

type KubeconfigFile struct {
	Path     string `json:"path"`
	Contexts int    `json:"contexts"`
	// Clusters are the ids this file contributes; a context another file already
	// provides is counted in Contexts but not named here.
	Clusters  []string `json:"clusters"`
	Removable bool     `json:"removable"`
	// Imported marks a pasted copy, which removing the source also deletes.
	Imported bool   `json:"imported"`
	Error    string `json:"error"`
}

type PreviewState string

const (
	PreviewNew PreviewState = "new"
	// PreviewRenamed is a new cluster whose context name is already taken.
	PreviewRenamed PreviewState = "renamed"
	PreviewKnown   PreviewState = "known"
	PreviewBroken  PreviewState = "broken"
)

// KubeconfigPreview is what adding a path or a paste would do, before it does it.
type KubeconfigPreview struct {
	Files []PreviewFile `json:"files"`
	// Skipped counts the entries of a folder that are not kubeconfigs.
	Skipped int `json:"skipped"`
}

type PreviewFile struct {
	Path     string           `json:"path"`
	Clusters []PreviewCluster `json:"clusters"`
}

type PreviewCluster struct {
	Name    string       `json:"name"`
	Context string       `json:"context"`
	Server  string       `json:"server"`
	State   PreviewState `json:"state"`
	Problem string       `json:"problem"`
}
