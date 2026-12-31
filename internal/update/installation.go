package update

import "runtime"

// installation is how one packaging of Nens gets replaced by a newer release.
type installation interface {
	// asset is the file this packaging is published as.
	asset(version string) string
	// automatic says whether apply can do the replacing.
	automatic() bool
	// apply replaces the running copy with the verified download. The process has
	// to quit after it returns.
	apply(download string) error
}

// Only Windows replaces itself. A macOS bundle and a Linux archive were put
// wherever their reader chose, so the release page is the honest answer there.
func current() installation {
	switch {
	case runtime.GOOS == "windows" && portable:
		return newPortableExe()
	case runtime.GOOS == "windows":
		return setupInstaller{launch: launchElevated}
	case runtime.GOOS == "darwin":
		return manual{suffix: "-macos-universal.zip"}
	default:
		return manual{suffix: "-linux-x64.tar.gz"}
	}
}

// manual is a copy only its owner can replace.
type manual struct{ suffix string }

func (m manual) asset(version string) string { return "nens-" + version + m.suffix }
func (manual) automatic() bool               { return false }
func (manual) apply(string) error            { return errManual }

// setupInstaller runs the NSIS installer, which replaces the installed copy.
type setupInstaller struct{ launch func(string) error }

func (setupInstaller) asset(version string) string {
	return "nens-" + version + "-windows-x64-setup.exe"
}
func (setupInstaller) automatic() bool { return true }
func (s setupInstaller) apply(download string) error {
	return s.launch(download)
}
