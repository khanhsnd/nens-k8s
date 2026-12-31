package update

import "golang.org/x/sys/windows"

// launchElevated goes through the shell: the NSIS manifest asks for
// administrator, and CreateProcess refuses such a program instead of prompting.
func launchElevated(path string) error {
	verb, err := windows.UTF16PtrFromString("runas")
	if err != nil {
		return err
	}
	file, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	return windows.ShellExecute(0, verb, file, nil, nil, windows.SW_SHOWNORMAL)
}
