package cluster

import (
	"regexp"
	"strings"
)

// Two wordings name the binary, and they put it on opposite sides of the word:
// client-go writes `executable aws not found`, while os/exec underneath writes
// `exec: "aws": executable file not found in $PATH`.
// Quoted first: os/exec's wording contains the other pattern as a substring, and
// matching that one against it yields the literal word "file".
var named = []*regexp.Regexp{
	regexp.MustCompile(`exec: "([^"]+)"`),
	regexp.MustCompile(`executable ([\w.\-/]+) not found`),
}

// Explain turns a connection failure into a sentence the reader can act on.
//
// Almost every failure here is one of a handful of causes, and client-go's wording
// describes the mechanism rather than the fix — "executable aws not found" is
// accurate and tells nobody that the app cannot see their shell's PATH. The
// original error still reaches nens.log; this is what reaches the sidebar.
//
// The returned text falls back to the error itself, so an unrecognised failure is
// reported as-is rather than guessed at.
func Explain(err error) string {
	if err == nil {
		return ""
	}
	text := err.Error()
	low := strings.ToLower(text)

	switch {
	case has(low, "not found", "not installed"):
		return notInstalled(text)

	case has(low, "interactive") && has(low, "terminal", "standard input", "stdin"):
		return "This context signs in through a credential plugin that wants a terminal. " +
			"Run its login command in one — `aws sso login`, `gcloud auth login`, `kubelogin get-token` " +
			"or whatever the kubeconfig names — then connect again."

	case has(low, "unauthorized", "the server has asked for the credentials"):
		return "The cluster rejected the credentials. They have most likely expired: " +
			"sign in again in a terminal, then connect again."

	case has(low, "forbidden"):
		return "Signed in, but this user may not read the cluster. Check the RBAC bindings for it."

	case has(low, "x509", "certificate"):
		return "The cluster's certificate was not accepted: " + text

	case has(low, "no such host", "connection refused", "network is unreachable"):
		return "The cluster's address did not answer. Check the network — a VPN is the usual reason " +
			"an address that resolves at work does not resolve here."

	case has(low, "deadline exceeded", "timeout", "timed out"):
		return "The cluster did not answer in time. If it signs in through a credential plugin, " +
			"that plugin may be waiting on a login that never completed."
	}
	return text
}

/*
Names the binary and says where the app looked, because the PATH is the whole
problem: `shellenv.Restore` widens it from the login shell at startup, so a plugin
that is still unreachable is one the shell cannot find either, or one installed
after the app started.
*/
func notInstalled(text string) string {
	name := "the credential plugin"
	for _, pattern := range named {
		if hit := pattern.FindStringSubmatch(text); hit != nil {
			name = "`" + hit[1] + "`"
			break
		}
	}
	return "This context signs in through " + name + ", which is not on the app's PATH. " +
		"Install it, or start Nens from a terminal that can already run it."
}

func has(text string, needles ...string) bool {
	for _, needle := range needles {
		if strings.Contains(text, needle) {
			return true
		}
	}
	return false
}
