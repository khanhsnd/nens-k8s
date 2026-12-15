//go:build portable

package update

// portable marks the Windows build shipped as a bare exe in a zip. Nothing
// installed it, so the installer must not be run over it: an NSIS setup would
// put a second copy in Program Files and leave this one where it is.
const portable = true
