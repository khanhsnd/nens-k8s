package health

import (
	"log/slog"
	"os"
	"path/filepath"
	"runtime/debug"
)

// CrashName is the file a fatal Go error's trace is appended to.
const CrashName = "nens-crash.txt"

// CaptureCrashes sends the runtime's own fatal output — an unrecovered panic, a
// concurrent map write, running out of memory — to a file. A windowed process
// has no console, so without this the trace is printed to nowhere and the app
// simply vanishes. The file is appended to, so an earlier crash survives a
// relaunch long enough to be sent.
func CaptureCrashes(dir string) {
	if dir == "" {
		return
	}
	file, err := os.OpenFile(filepath.Join(dir, CrashName), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
	if err != nil {
		slog.Warn("crash traces will not be kept", "error", err)
		return
	}
	defer file.Close() // SetCrashOutput keeps its own duplicate of the descriptor
	if err := debug.SetCrashOutput(file, debug.CrashOptions{}); err != nil {
		slog.Warn("crash traces will not be kept", "error", err)
	}
}
