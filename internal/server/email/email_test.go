package email

import (
	"context"
	"errors"
	"testing"

	"github.com/resend/resend-go/v3"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type fakeSender struct {
	lastReq *resend.SendEmailRequest
	err     error
	calls   int
}

func (f *fakeSender) SendWithContext(_ context.Context, params *resend.SendEmailRequest) (*resend.SendEmailResponse, error) {
	f.calls++
	f.lastReq = params
	if f.err != nil {
		return nil, f.err
	}
	return &resend.SendEmailResponse{Id: "email_test_123"}, nil
}

func TestMaskEmail(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{name: "empty", input: "", want: ""},
		{name: "whitespace only", input: "   ", want: ""},
		{name: "no at sign", input: "invalid", want: "***"},
		{name: "leading at sign", input: "@example.com", want: "***"},
		{name: "trailing at sign", input: "user@", want: "***"},
		{name: "normal email", input: "juan@merki.app", want: "j***@merki.app"},
		{name: "single char local", input: "a@merki.app", want: "a***@merki.app"},
		{name: "trimmed and utf-8 local", input: "  ñandú@merki.app  ", want: "ñ***@merki.app"},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			assert.Equal(t, tc.want, MaskEmail(tc.input))
		})
	}
}

func TestNewServiceWithSender_ValidationAndDefaultBranding(t *testing.T) {
	_, err := NewServiceWithSender(Config{}, nil, nil)
	require.Error(t, err)

	sender := &fakeSender{}
	svc, err := NewServiceWithSender(Config{
		FromEmail: "hola@somosmerki.app",
		FromName:  "Merki",
	}, sender, nil)
	require.NoError(t, err)

	err = svc.SendWelcome(context.Background(), "maria@example.com", "María")
	require.NoError(t, err)
	require.Equal(t, 1, sender.calls)
	assert.Equal(t, "Merki <hola@somosmerki.app>", sender.lastReq.From)
	assert.Equal(t, []string{"maria@example.com"}, sender.lastReq.To)
	assert.Contains(t, sender.lastReq.Html, defaultAppURL)
	assert.Contains(t, sender.lastReq.Html, defaultSupportEmail)
}

func TestEmailService_AllTemplatesAndHTMLEscaping(t *testing.T) {
	xssPayload := `<script>alert("xss")</script>`
	escapedPayload := `&lt;script&gt;alert(&#34;xss&#34;)&lt;/script&gt;`

	tests := []struct {
		name            string
		call            func(svc Service) error
		wantSubject     string
		wantContains    []string
		wantNotContains []string
	}{
		{
			name: "welcome template escapes untrusted name",
			call: func(svc Service) error {
				return svc.SendWelcome(context.Background(), "u@example.com", xssPayload)
			},
			wantSubject:     "¡Bienvenido a Merki!",
			wantContains:    []string{escapedPayload, "https://custom.merki.app"},
			wantNotContains: []string{xssPayload},
		},
		{
			name: "payment approved template renders premiumUntil and escapes name",
			call: func(svc Service) error {
				return svc.SendPaymentApproved(context.Background(), "u@example.com", xssPayload, "12/01/2027")
			},
			wantSubject:     "¡Pago aprobado! Ya eres premium",
			wantContains:    []string{escapedPayload, "12/01/2027"},
			wantNotContains: []string{xssPayload},
		},
		{
			name: "payment rejected template escapes reason and customMessage",
			call: func(svc Service) error {
				return svc.SendPaymentRejected(context.Background(), "u@example.com", "Ana", "<b>Referencia inválida</b>", xssPayload)
			},
			wantSubject:     "No pudimos procesar tu pago",
			wantContains:    []string{"&lt;b&gt;Referencia inválida&lt;/b&gt;", escapedPayload},
			wantNotContains: []string{"<b>Referencia inválida</b>", xssPayload},
		},
		{
			name: "password reset template renders resetURL and escapes name",
			call: func(svc Service) error {
				return svc.SendPasswordReset(context.Background(), "u@example.com", xssPayload, "https://somosmerki.app/reset?token=abc123")
			},
			wantSubject:     "Restablece tu contraseña en Merki",
			wantContains:    []string{escapedPayload, "https://somosmerki.app/reset?token=abc123"},
			wantNotContains: []string{xssPayload},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			sender := &fakeSender{}
			svc, err := NewServiceWithSender(Config{
				FromEmail:    "hola@somosmerki.app",
				FromName:     "Merki",
				AppURL:       "https://custom.merki.app",
				ImageBaseURL: "https://cdn.merki.app",
				SupportEmail: "soporte@merki.app",
				SupportPhone: "+58 412-000-0000",
			}, sender, nil)
			require.NoError(t, err)

			err = tc.call(svc)
			require.NoError(t, err)
			require.Equal(t, 1, sender.calls)
			assert.Equal(t, tc.wantSubject, sender.lastReq.Subject)
			for _, sub := range tc.wantContains {
				assert.Contains(t, sender.lastReq.Html, sub)
			}
			for _, sub := range tc.wantNotContains {
				assert.NotContains(t, sender.lastReq.Html, sub)
			}
		})
	}
}

func TestEmailService_PropagatesSenderError(t *testing.T) {
	boom := errors.New("resend unavailable")
	sender := &fakeSender{err: boom}
	svc, err := NewServiceWithSender(Config{FromEmail: "a@b.com", FromName: "Merki"}, sender, nil)
	require.NoError(t, err)

	assert.ErrorIs(t, svc.SendWelcome(context.Background(), "u@e.com", "Ana"), boom)
	assert.ErrorIs(t, svc.SendPaymentApproved(context.Background(), "u@e.com", "Ana", "01/01/2027"), boom)
	assert.ErrorIs(t, svc.SendPaymentRejected(context.Background(), "u@e.com", "Ana", "Motivo", ""), boom)
	assert.ErrorIs(t, svc.SendPasswordReset(context.Background(), "u@e.com", "Ana", "https://merki.app/r"), boom)
}
