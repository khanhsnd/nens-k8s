package shellenv

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestMergeAppendsOnlyWhatIsMissing(t *testing.T) {
	sep := string(filepath.ListSeparator)
	current := strings.Join([]string{"/usr/bin", "/bin"}, sep)
	extra := strings.Join([]string{"/bin", "/opt/homebrew/bin", "/usr/bin", "/opt/homebrew/bin"}, sep)

	merged, added := merge(current, extra)

	if added != 1 {
		t.Fatalf("added = %d, want 1", added)
	}
	want := strings.Join([]string{"/usr/bin", "/bin", "/opt/homebrew/bin"}, sep)
	if merged != want {
		t.Fatalf("merged = %q, want %q", merged, want)
	}
}

func TestMergeKeepsExistingPrecedence(t *testing.T) {
	sep := string(filepath.ListSeparator)
	merged, added := merge("/usr/bin", strings.Join([]string{"/opt/homebrew/bin", "/usr/bin"}, sep))

	if added != 1 {
		t.Fatalf("added = %d, want 1", added)
	}
	// The existing entry must stay first, so a binary that already resolved keeps
	// resolving to the same file.
	if !strings.HasPrefix(merged, "/usr/bin"+sep) {
		t.Fatalf("merged = %q, want it to start with the original entry", merged)
	}
}

func TestRestoreWidensPathFromTheShell(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("PATH comes from the registry on Windows")
	}

	dir := t.TempDir()
	extra := filepath.Join(dir, "tools")
	// A stand-in login shell: it ignores its arguments and prints one PATH, which
	// is all Restore reads. The real one is the user's and must not be run here.
	fake := filepath.Join(dir, "shell")
	script := "#!/bin/sh\nprintf '%s' \"/usr/bin:" + extra + "\"\n"
	if err := os.WriteFile(fake, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}

	t.Setenv("SHELL", fake)
	t.Setenv("PATH", "/usr/bin")

	Restore()

	if got := os.Getenv("PATH"); !strings.Contains(got, extra) {
		t.Fatalf("PATH = %q, want it to contain %q", got, extra)
	}
}

func TestRestoreLeavesPathAloneWhenTheShellFails(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("PATH comes from the registry on Windows")
	}

	t.Setenv("SHELL", filepath.Join(t.TempDir(), "missing"))
	t.Setenv("PATH", "/usr/bin")

	Restore()

	if got := os.Getenv("PATH"); got != "/usr/bin" {
		t.Fatalf("PATH = %q, want it untouched", got)
	}
}
