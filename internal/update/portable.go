//go:build portable

package update

// portable marks the Windows build shipped as a bare exe in a zip. Nothing
// installed it, so it replaces its own exe instead of running the installer —
// see portableExe.
const portable = true
