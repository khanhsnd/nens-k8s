package health

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const (
	// WebviewLogName is where WebView2's own Chromium log goes when asked for.
	WebviewLogName = "webview2.log"

	webviewLogEnv = "NENS_WEBVIEW_LOG"
	browserArgEnv = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"
)

// EnableWebviewLog turns on WebView2's Chromium logging when NENS_WEBVIEW_LOG=1,
// which records what nens.log cannot see: a GPU process that died, a renderer
// that was blocked, a sandbox that would not start. It returns the log's path,
// or "" when the switch is off.
//
// The runtime reads WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS once, when the window
// creates its environment, so this must run before wails.Run. The variable
// replaces the arguments Wails passes rather than adding to them, which is why
// the ones Wails would have sent are repeated here.
func EnableWebviewLog(dir string, gpuOff bool) string {
	if os.Getenv(webviewLogEnv) != "1" || dir == "" {
		return ""
	}
	path := filepath.Join(dir, WebviewLogName)
	_ = os.Setenv(browserArgEnv, browserArgs(os.Getenv(browserArgEnv), path, gpuOff))
	return path
}

// browserArgs keeps whatever the user already set, adds logging, and restates
// the switches Wails passes itself: --disable-gpu when asked, and the SmartScreen
// feature Wails turns off unless EnableFraudulentWebsiteDetection is set.
func browserArgs(existing string, logFile string, gpuOff bool) string {
	args := []string{}
	if existing = strings.TrimSpace(existing); existing != "" {
		args = append(args, existing)
	}
	args = append(args, "--enable-logging", "--v=1", fmt.Sprintf("--log-file=%q", logFile))
	if gpuOff {
		args = append(args, "--disable-gpu")
	}
	args = append(args, "--disable-features=msSmartScreenProtection")
	return strings.Join(args, " ")
}
