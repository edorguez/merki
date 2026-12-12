package models

import (
	"testing"
	"time"
	"unicode/utf8"

	"github.com/stretchr/testify/assert"
)

func TestUser_IsActivePremiumAt(t *testing.T) {
	now := time.Date(2026, 12, 12, 15, 0, 0, 0, time.UTC)
	before := now.Add(-time.Second)
	equal := now
	after := now.Add(time.Second)

	tests := []struct {
		name         string
		isPremium    bool
		premiumUntil *time.Time
		want         bool
	}{
		{
			name:         "not premium with future date returns false",
			isPremium:    false,
			premiumUntil: &after,
			want:         false,
		},
		{
			name:         "not premium with nil date returns false",
			isPremium:    false,
			premiumUntil: nil,
			want:         false,
		},
		{
			name:         "premium with nil PremiumUntil returns false",
			isPremium:    true,
			premiumUntil: nil,
			want:         false,
		},
		{
			name:         "premium expired before now returns false",
			isPremium:    true,
			premiumUntil: &before,
			want:         false,
		},
		{
			name:         "premium equal to now returns false (strictly after)",
			isPremium:    true,
			premiumUntil: &equal,
			want:         false,
		},
		{
			name:         "premium after now returns true",
			isPremium:    true,
			premiumUntil: &after,
			want:         true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			u := &User{
				IsPremium:    tc.isPremium,
				PremiumUntil: tc.premiumUntil,
			}
			assert.Equal(t, tc.want, u.IsActivePremiumAt(now))
		})
	}
}

func TestTruncateName(t *testing.T) {
	tests := []struct {
		name  string
		input string
		want  string
	}{
		{
			name:  "empty string",
			input: "",
			want:  "",
		},
		{
			name:  "whitespace only is trimmed to empty",
			input: "   \t\n  ",
			want:  "",
		},
		{
			name:  "short ASCII name preserved with whitespace trimmed",
			input: "  María  ",
			want:  "María",
		},
		{
			name:  "exact 20 Spanish runes preserved",
			input: "José Ángel Peña Niño", // 20 runes
			want:  "José Ángel Peña Niño",
		},
		{
			name:  "over 20 multi-byte Spanish runes truncated cleanly without splitting UTF-8",
			input: "  José Ángel Núñez-Rodríguez  ",
			want:  "José Ángel Núñez-Rod",
		},
		{
			name:  "all multi-byte accented characters over limit",
			input: "áéíóúñÁÉÍÓÚÑüÜáéíóúñEXTRA",
			want:  "áéíóúñÁÉÍÓÚÑüÜáéíóúñ",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := TruncateName(tc.input)
			assert.Equal(t, tc.want, got)
			assert.True(t, utf8.ValidString(got), "result must remain valid UTF-8")
			assert.LessOrEqual(t, utf8.RuneCountInString(got), maxNameLength)
		})
	}
}
