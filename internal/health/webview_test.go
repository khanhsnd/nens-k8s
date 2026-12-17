package health

import (
	"strings"
	"testing"
)

func TestBrowserArgsRestateWhatWailsWouldPass(t *testing.T) {
	got := browserArgs("", `C:\Users\An Nguyen\AppData\Roaming\Nens\webview2.log`, true)

	for _, want := range []string{
		"--enable-logging",
		"--v=1",
		`--log-file="C:\\Users\\An Nguyen\\AppData\\Roaming\\Nens\\webview2.log"`,
		"--disable-gpu",
		"--disable-features=msSmartScreenProtection",
	} {
		if !strings.Contains(got, want) {
			t.Errorf("args = %q, missing %q", got, want)
		}
	}
}

func TestBrowserArgsKeepTheUsersOwn(t *testing.T) {
	got := browserArgs("--proxy-server=http://proxy:8080", "x.log", false)
	if !strings.HasPrefix(got, "--proxy-server=http://proxy:8080 ") {
		t.Errorf("args = %q, want the user's arguments kept first", got)
	}
	if strings.Contains(got, "--disable-gpu") {
		t.Errorf("args = %q, --disable-gpu only when asked", got)
	}
}

func TestTheWebviewLogIsOffByDefault(t *testing.T) {
	t.Setenv(webviewLogEnv, "")
	t.Setenv(browserArgEnv, "")
	if path := EnableWebviewLog(t.TempDir(), false); path != "" {
		t.Errorf("EnableWebviewLog = %q with the switch off", path)
	}
}
