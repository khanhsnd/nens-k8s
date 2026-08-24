package cluster

import (
	"context"
	"sync"
	"time"

	"nens-k8s/internal/domain"

	apimeta "k8s.io/apimachinery/pkg/api/meta"
	"k8s.io/client-go/discovery"
	"k8s.io/client-go/discovery/cached/memory"
	"k8s.io/client-go/dynamic"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/restmapper"
)

/*
How long the first call to the API server may take.

It covers a credential plugin as well as the request, because the plugin runs
inside the round trip — and a plugin can wait forever: kubelogin opens a browser
and blocks on the redirect, so a login the user abandons is a connection that never
resolves. A minute is long enough to sign in and short enough that the sidebar
stops saying "connecting" when nobody is going to.

It is deliberately not on the connection's own config: that one is what the
informers watch with, and a watch is supposed to stay open.
*/
const probeTimeout = time.Minute

type Clients struct {
	Config    *rest.Config
	Dynamic   dynamic.Interface
	Clientset kubernetes.Interface
	Discovery discovery.CachedDiscoveryInterface
	Mapper    apimeta.RESTMapper
}

type Connection struct {
	mu      sync.RWMutex
	meta    domain.Cluster
	clients Clients

	ctx    context.Context
	cancel context.CancelFunc
}

func Dial(parent context.Context, meta domain.Cluster, config *rest.Config) (*Connection, error) {
	clientset, err := kubernetes.NewForConfig(config)
	if err != nil {
		return nil, err
	}
	dyn, err := dynamic.NewForConfig(config)
	if err != nil {
		return nil, err
	}

	probe := rest.CopyConfig(config)
	probe.Timeout = probeTimeout
	prober, err := kubernetes.NewForConfig(probe)
	if err != nil {
		return nil, err
	}

	version, err := prober.Discovery().ServerVersion()
	if err != nil {
		return nil, err
	}

	cached := memory.NewMemCacheClient(clientset.Discovery())

	meta.Version = version.GitVersion
	meta.Phase = domain.PhaseConnected
	meta.Error = ""

	return NewConnection(parent, meta, Clients{
		Config:    config,
		Dynamic:   dyn,
		Clientset: clientset,
		Discovery: cached,
		Mapper:    restmapper.NewDeferredDiscoveryRESTMapper(cached),
	}), nil
}

func NewConnection(parent context.Context, meta domain.Cluster, clients Clients) *Connection {
	ctx, cancel := context.WithCancel(parent)

	return &Connection{
		meta:    meta,
		clients: clients,
		ctx:     ctx,
		cancel:  cancel,
	}
}

func (c *Connection) Meta() domain.Cluster {
	c.mu.RLock()
	defer c.mu.RUnlock()

	return c.meta
}

func (c *Connection) Rename(name string) {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.meta.Name = name
}

func (c *Connection) RESTConfig() *rest.Config { return c.clients.Config }

func (c *Connection) Dynamic() dynamic.Interface { return c.clients.Dynamic }

func (c *Connection) Clientset() kubernetes.Interface { return c.clients.Clientset }

func (c *Connection) Discovery() discovery.CachedDiscoveryInterface { return c.clients.Discovery }

func (c *Connection) Mapper() apimeta.RESTMapper { return c.clients.Mapper }

func (c *Connection) Context() context.Context { return c.ctx }

func (c *Connection) Close() { c.cancel() }
