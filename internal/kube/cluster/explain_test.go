package cluster

import (
	"errors"
	"strings"
	"testing"
)

func TestExplain(t *testing.T) {
	cases := []struct {
		name string
		err  string
		want string
	}{
		{
			// client-go's own wording when the plugin is not on PATH.
			name: "plugin missing, client-go wording",
			err: "exec: executable aws not found\n\nIt looks like you are trying to use a " +
				"client-go credential plugin that is not installed.",
			want: "`aws`",
		},
		{
			// os/exec's wording, which surfaces on some paths instead.
			name: "plugin missing, os/exec wording",
			err:  `exec: "gke-gcloud-auth-plugin": executable file not found in $PATH`,
			want: "`gke-gcloud-auth-plugin`",
		},
		{
			name: "plugin missing, no name to quote",
			err:  "credential plugin is not installed",
			want: "the credential plugin",
		},
		{
			name: "wants a terminal",
			err:  "exec plugin: interactive mode required but standard input is not a terminal",
			want: "Run its login command",
		},
		{
			name: "credentials rejected",
			err:  `Unauthorized`,
			want: "expired",
		},
		{
			name: "no permission",
			err:  `pods is forbidden: User "dev" cannot list resource "pods"`,
			want: "RBAC",
		},
		{
			name: "certificate",
			err:  "x509: certificate signed by unknown authority",
			want: "certificate was not accepted",
		},
		{
			name: "unreachable",
			err:  `dial tcp: lookup api.internal: no such host`,
			want: "VPN",
		},
		{
			name: "timed out",
			err:  "context deadline exceeded",
			want: "did not answer in time",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := Explain(errors.New(tc.err))
			if !strings.Contains(got, tc.want) {
				t.Fatalf("Explain(%q)\n  = %q\n want it to contain %q", tc.err, got, tc.want)
			}
		})
	}
}

func TestExplainPassesUnknownFailuresThrough(t *testing.T) {
	err := errors.New("something nobody has seen before")

	if got := Explain(err); got != err.Error() {
		t.Fatalf("Explain = %q, want the original error", got)
	}
}

func TestExplainOfNil(t *testing.T) {
	if got := Explain(nil); got != "" {
		t.Fatalf("Explain(nil) = %q, want empty", got)
	}
}
