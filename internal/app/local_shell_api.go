package app

import (
	"context"

	"nens-k8s/internal/domain"
)

// LocalShellAPI is the terminal Lens opens from its status bar: a shell on this
// machine with KUBECONFIG set to the active cluster.
type LocalShellAPI struct {
	shells domain.LocalShell
	ctx    context.Context
}

func NewLocalShellAPI(shells domain.LocalShell) *LocalShellAPI {
	return &LocalShellAPI{shells: shells}
}

func (a *LocalShellAPI) bind(ctx context.Context) {
	a.ctx = ctx
}

func (a *LocalShellAPI) Start(token string, clusterID string, opts domain.ExecOptions) error {
	return a.shells.Start(a.ctx, token, clusterID, opts)
}

func (a *LocalShellAPI) Send(token string, data string) error {
	return a.shells.Send(token, data)
}

func (a *LocalShellAPI) Resize(token string, cols uint16, rows uint16) error {
	return a.shells.Resize(token, cols, rows)
}

func (a *LocalShellAPI) Stop(token string) error {
	return a.shells.Stop(token)
}
