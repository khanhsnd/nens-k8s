package main

import (
	"context"
	"embed"
	"encoding/json"
	"log/slog"
	"os"

	"nens-k8s/internal/app"
	"nens-k8s/internal/config"
	"nens-k8s/internal/health"
	"nens-k8s/internal/logging"
	"nens-k8s/internal/shellenv"
	"nens-k8s/internal/update"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

//go:embed all:frontend/dist
var assets embed.FS

// NENS_DISABLE_GPU=1 starts the webview without hardware acceleration.
const gpuEnv = "NENS_DISABLE_GPU"

//go:embed wails.json
var project []byte

func version() string {
	var info struct {
		Info struct {
			ProductVersion string `json:"productVersion"`
		} `json:"info"`
	}
	if err := json.Unmarshal(project, &info); err != nil || info.Info.ProductVersion == "" {
		return "dev"
	}
	return info.Info.ProductVersion
}

func main() {
	dir, _ := config.Dir()
	stop := logging.Setup(dir)

	// Before anything else can fail: a windowed process has no console, so a
	// fatal Go error is otherwise printed to nowhere.
	health.CaptureCrashes(dir)

	current := version()
	// A GPU driver that hangs WebView2 freezes the window outright; this is the
	// switch a user can flip without a new build.
	gpuOff := os.Getenv(gpuEnv) == "1"
	webviewLog := health.EnableWebviewLog(dir, gpuOff)
	slog.Info("nens starting", append([]any{
		"version", current, "config", dir, "gpu_disabled", gpuOff, "webview_log", webviewLog,
	}, health.Describe()...)...)

	// What a portable update renamed out of the way could not be deleted while it ran.
	update.CleanUp()

	// Before anything can dial a cluster: a kubeconfig may name a credential
	// plugin, and a windowed process cannot see where those are installed.
	shellenv.Restore()

	logger, level := logging.Wails()
	watchdog := health.NewWatchdog(dir)
	watching, stopWatching := context.WithCancel(context.Background())
	go watchdog.Run(watching)

	application := app.New(current, watchdog)

	err := wails.Run(&options.App{
		Title:            "Nens",
		Width:            1440,
		Height:           900,
		MinWidth:         1100,
		MinHeight:        680,
		AssetServer:      &assetserver.Options{Assets: assets},
		BackgroundColour: &options.RGBA{R: 10, G: 12, B: 16, A: 1},
		Logger:           logger,
		LogLevel:         level,
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
			WebviewGpuIsDisabled: gpuOff,
		},
		OnStartup:  application.Startup,
		OnDomReady: application.DomReady,
		OnShutdown: application.Shutdown,
		Bind:       application.Bindings(),
	})
	stopWatching()
	if err != nil {
		slog.Error("nens stopped", "error", err)
		stop()
		os.Exit(1)
	}

	slog.Info("nens stopped")
	stop()
}
