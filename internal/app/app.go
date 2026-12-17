package app

import (
	"context"

	"nens-k8s/internal/config"
	"nens-k8s/internal/domain"
	"nens-k8s/internal/event"
	"nens-k8s/internal/fonts"
	"nens-k8s/internal/kube/cluster"
	"nens-k8s/internal/kube/discovery"
	"nens-k8s/internal/kube/exec"
	"nens-k8s/internal/kube/forward"
	"nens-k8s/internal/kube/helm"
	"nens-k8s/internal/kube/kubeconfig"
	"nens-k8s/internal/kube/logs"
	"nens-k8s/internal/kube/metrics"
	"nens-k8s/internal/kube/pods"
	"nens-k8s/internal/kube/resource"
	"nens-k8s/internal/update"
)

type App struct {
	bus         *event.Bus
	registry    domain.ClusterRegistry
	clusters    *ClusterAPI
	kubeconfigs *KubeconfigAPI
	discovery   *DiscoveryAPI
	resources   *ResourceAPI
	metrics     *MetricsAPI
	containers  *ContainerAPI
	logs        *LogAPI
	shells      *ExecAPI
	localShells *LocalShellAPI
	forwards    *PortForwardAPI
	helm        *HelmAPI
	settings    *SettingsAPI
	updates     *UpdateAPI
	health      *HealthAPI

	ctx context.Context
}

func New(version string, liveness domain.Liveness) *App {
	bus := event.NewBus()
	store := config.NewStore()
	loader := kubeconfig.NewLoader(store)
	registry := cluster.NewRegistry(loader, bus)
	return &App{
		bus:         bus,
		registry:    registry,
		clusters:    NewClusterAPI(registry),
		kubeconfigs: NewKubeconfigAPI(loader),
		discovery:   NewDiscoveryAPI(discovery.NewCache(registry)),
		resources:   NewResourceAPI(resource.NewStore(registry, bus), resource.NewEditor(registry)),
		metrics:     NewMetricsAPI(metrics.NewReader(registry)),
		containers:  NewContainerAPI(pods.NewResolver(registry)),
		logs:        NewLogAPI(logs.NewStreamer(registry, bus)),
		shells:      NewExecAPI(exec.NewRunner(registry, bus)),
		localShells: NewLocalShellAPI(exec.NewLocal(loader, bus)),
		forwards:    NewPortForwardAPI(forward.NewRegistry(registry, bus, store)),
		helm:        NewHelmAPI(helm.NewClient(registry)),
		settings:    NewSettingsAPI(store, fonts.NewSource(), version),
		updates:     NewUpdateAPI(update.NewFeed(version)),
		health:      NewHealthAPI(liveness),
	}
}

func (a *App) Startup(ctx context.Context) {
	a.ctx = ctx
	a.bus.Bind(ctx)
	a.clusters.bind(ctx)
	a.kubeconfigs.bind(ctx)
	a.discovery.bind(ctx)
	a.resources.bind(ctx)
	a.metrics.bind(ctx)
	a.containers.bind(ctx)
	a.logs.bind(ctx)
	a.shells.bind(ctx)
	a.localShells.bind(ctx)
	a.forwards.bind(ctx)
	a.settings.bind(ctx)
	a.updates.bind(ctx)
	a.health.bind(ctx)
}

func (a *App) DomReady(_ context.Context) {
	a.health.domReady()
}

func (a *App) Shutdown(_ context.Context) {
	a.registry.Shutdown()
}

func (a *App) Bindings() []any {
	return []any{
		a.clusters,
		a.kubeconfigs,
		a.discovery,
		a.resources,
		a.metrics,
		a.containers,
		a.logs,
		a.shells,
		a.localShells,
		a.forwards,
		a.helm,
		a.settings,
		a.updates,
		a.health,
	}
}
