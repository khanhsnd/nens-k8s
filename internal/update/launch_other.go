//go:build !windows

package update

func launchElevated(string) error { return errManual }
