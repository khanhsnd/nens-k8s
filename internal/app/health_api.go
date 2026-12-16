package app

import (
	"context"
	"log/slog"

	"nens-k8s/internal/domain"
)

// HealthAPI is the frontend's heartbeat, and the log lines that say how far a
// launch got: window created, page loaded, then the first beat.
type HealthAPI struct {
	liveness domain.Liveness
}

func NewHealthAPI(liveness domain.Liveness) *HealthAPI {
	return &HealthAPI{liveness: liveness}
}

func (a *HealthAPI) bind(_ context.Context) {
	slog.Info("window and webview created")
}

func (a *HealthAPI) domReady() {
	slog.Info("page loaded")
}

// Beat is called by the page every few seconds while it runs.
func (a *HealthAPI) Beat() {
	a.liveness.Beat()
}
