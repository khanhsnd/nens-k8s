//go:build windows

package exec

import (
	"os"
	"os/exec"
)

// defaultShell prefers PowerShell 7, then the Windows PowerShell every install
// has, then whatever ComSpec names.
func defaultShell() []string {
	for _, name := range []string{"pwsh.exe", "powershell.exe"} {
		if path, err := exec.LookPath(name); err == nil {
			return []string{path, "-NoLogo"}
		}
	}
	if comspec := os.Getenv("ComSpec"); comspec != "" {
		return []string{comspec}
	}
	return []string{"cmd.exe"}
}
