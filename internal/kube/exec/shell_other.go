//go:build !windows

package exec

import (
	"os"
	"os/exec"
)

// defaultShell is the user's login shell, the one their own terminal opens.
func defaultShell() []string {
	if shell := os.Getenv("SHELL"); shell != "" {
		return []string{shell, "-l"}
	}
	for _, name := range []string{"bash", "zsh", "sh"} {
		if path, err := exec.LookPath(name); err == nil {
			return []string{path, "-l"}
		}
	}
	return []string{"/bin/sh"}
}
