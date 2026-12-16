package health

import (
	"fmt"

	"github.com/wailsapp/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

// Describe names the OS build and the WebView2 runtime the window will use —
// the two facts a "the window never opens" report cannot be read without.
func Describe() []any {
	v := windows.RtlGetVersion()
	attrs := []any{"os", fmt.Sprintf("windows %d.%d.%d", v.MajorVersion, v.MinorVersion, v.BuildNumber)}

	version, err := webviewloader.GetAvailableCoreWebView2BrowserVersionString("")
	switch {
	case err != nil:
		attrs = append(attrs, "webview2", "unreadable: "+err.Error())
	case version == "":
		attrs = append(attrs, "webview2", "not installed")
	default:
		attrs = append(attrs, "webview2", version)
	}
	return attrs
}
