//go:build !windows

package health

import "runtime"

// Describe names the platform; only Windows has a webview runtime to report.
func Describe() []any {
	return []any{"os", runtime.GOOS + "/" + runtime.GOARCH}
}
