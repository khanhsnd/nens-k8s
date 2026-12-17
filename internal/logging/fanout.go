package logging

import "io"

// fanout writes every line to each sink, and a sink that fails does not stop the
// next. io.MultiWriter stops at the first error, which on Windows starved the log:
// a release exe is a GUI-subsystem program with no console, every os.Stderr write
// fails with "the handle is invalid", and nens.log stayed at 0 bytes.
//
// The write succeeds when any sink took the line — the file is first because it
// is the one that matters; the console only exists under `wails dev`.
type fanout []io.Writer

func (f fanout) Write(p []byte) (int, error) {
	var first error
	wrote := false
	for _, sink := range f {
		if _, err := sink.Write(p); err != nil {
			if first == nil {
				first = err
			}
			continue
		}
		wrote = true
	}
	if wrote {
		return len(p), nil
	}
	return 0, first
}
