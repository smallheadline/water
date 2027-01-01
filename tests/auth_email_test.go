// Run with "go test tests/auth_email_test.go" from the repository root.
// Exercise Go's real template parser, escaping and conditional branches offline.
package email

import (
	"bytes"
	"html/template"
	"os"
	"strings"
	"testing"
)

func render(t *testing.T, file string, data map[string]any) string {
	t.Helper()
	source, err := os.ReadFile("../supabase/templates/" + file)
	if err != nil {
		t.Fatal(err)
	}
	tmpl, err := template.New(file).Parse(strings.TrimSpace(string(source)))
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if err := tmpl.Execute(&out, data); err != nil {
		t.Fatal(err)
	}
	return out.String()
}

func TestAuthEmails(t *testing.T) {
	for _, kind := range []struct{ file, path, en, es string }{
		{"confirmation", "register?step=verify", "Verify your ARWater email", "Verifica tu correo de ARWater"},
		{"invite", "password?type=invite", "Your ARWater volunteer invitation", "Tu invitación al voluntariado de ARWater"},
		{"recovery", "password?type=recovery", "Reset your ARWater password", "Restablece tu contraseña de ARWater"},
	} {
		t.Run(kind.file, func(t *testing.T) {
			for _, meta := range []map[string]any{
				nil, {}, {"language": "es"}, {"language": "en"}, {"language": "fr"},
				{"language": true}, {"language": []string{"es"}}, {"language": "es\r\nBcc: unsafe"},
				{"role": "admin", "language": map[string]any{"unsafe": "es"}},
			} {
				lang, title, warning := "en", kind.en, "Never share"
				if meta["language"] == "es" {
					lang, title, warning = "es", kind.es, "No lo compartas"
				}
				data := map[string]any{"SiteURL": "https://test.invalid", "Data": meta,
					"Token": "012345", "TokenHash": "unsafe", "ConfirmationURL": "unsafe",
					"Email": "unsafe", "RedirectTo": "unsafe"}
				subject := render(t, kind.file+".subject.txt", data)
				body := render(t, kind.file+".html", data)
				if subject != title || strings.Contains(body, "unsafe") ||
					strings.Contains(body, "#ZgotmplZ") || strings.Count(body, "012345") != 1 ||
					strings.Count(body, "href=") != 1 {
					t.Fatalf("invalid subject, token or link for %v", meta)
				}
				for _, expected := range []string{title, warning, "15 min", "Fort Smith Students for Progress",
					"lang=\"" + lang + "\"", "https://test.invalid/icons/email-logo.png",
					"href=\"https://test.invalid/login/" + kind.path + "&amp;lang=" + lang + "\""} {
					if !strings.Contains(body, expected) {
						t.Fatalf("missing %q for %v", expected, meta)
					}
				}
			}
		})
	}
}
