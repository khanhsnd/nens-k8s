// Package shellenv gives a windowed process the PATH its owner's terminal has.
//
// A desktop app launched from Finder or a Start-menu tile inherits a PATH that
// predates the user's shell profile: on macOS that is /usr/bin:/bin:/usr/sbin:/sbin
// and nothing else. Kubeconfigs routinely name credential plugins — aws, gcloud,
// az, kubelogin — that live somewhere else entirely, and client-go can only report
// that the binary does not exist. Running the same app from a terminal works, which
// is what makes this so confusing to hit.
package shellenv

import (
	"context"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// A login shell sources the user's profile, which is the whole point, and that can
// be slow enough to notice. Past this the app starts with the PATH it already had.
const probeTimeout = 3 * time.Second

// Restore merges the login shell's PATH into this process's own. It is additive:
// entries already on PATH keep their position and their precedence, so this can
// only make more binaries reachable, never shadow one that already resolved.
func Restore() {
	// Windows resolves PATH from the registry for every process, GUI or not.
	if runtime.GOOS == "windows" {
		return
	}

	found, err := login()
	if err != nil {
		slog.Debug("could not read the login shell's PATH", "error", err)
		return
	}

	merged, added := merge(os.Getenv("PATH"), found)
	if added == 0 {
		return
	}
	if err := os.Setenv("PATH", merged); err != nil {
		slog.Warn("could not widen PATH", "error", err)
		return
	}
	slog.Info("PATH widened from the login shell", "added", added, "shell", shell())
}

func shell() string {
	if sh := os.Getenv("SHELL"); sh != "" {
		return sh
	}
	return "/bin/sh"
}

func login() (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), probeTimeout)
	defer cancel()

	// -l runs the profile; printf rather than echo because the PATH is data.
	cmd := exec.CommandContext(ctx, shell(), "-l", "-c", `printf '%s' "$PATH"`)
	// A login shell that finds a terminal may print a banner or prompt for input;
	// with no stdin it cannot block waiting for one.
	cmd.Stdin = nil

	out, err := cmd.Output()
	if err != nil {
		return "", err
	}
	return string(out), nil
}

// merge appends the entries of `extra` that `current` does not already hold.
func merge(current string, extra string) (string, int) {
	list := filepath.SplitList(current)
	seen := make(map[string]bool, len(list))
	for _, dir := range list {
		seen[dir] = true
	}

	added := 0
	for _, dir := range filepath.SplitList(strings.TrimSpace(extra)) {
		if dir == "" || seen[dir] {
			continue
		}
		seen[dir] = true
		list = append(list, dir)
		added++
	}
	return strings.Join(list, string(filepath.ListSeparator)), added
}
