package domain

import "context"

type UpdateStatus struct {
	Current    string `json:"current"`
	Latest     string `json:"latest"`
	Available  bool   `json:"available"`
	CanInstall bool   `json:"canInstall"`
	Page       string `json:"page"`
	// Upgrade is the one-line command this platform's package manager offers, or
	// empty where there is none — a view that guessed it would have to know the OS.
	Upgrade     string `json:"upgrade"`
	Development bool   `json:"development"`
}

// Updater answers where this copy of Nens stands against the published releases,
// and hands back the path of a verified installer to run.
type Updater interface {
	Status(ctx context.Context) (UpdateStatus, error)
	Download(ctx context.Context) (string, error)
}
