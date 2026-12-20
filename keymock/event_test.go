package keymock

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRejectUnsafeEvents(t *testing.T) {
	dir := t.TempDir()
	h := Handler(dir)
	for _, body := range []string{
		`{"user_id":1,"token_id":2,"created_time":1,"masked_key":"unmasked-value"}`,
		`{"user_id":0,"token_id":2,"created_time":1,"masked_key":"abcd**********1234"}`,
		strings.Repeat("x", 2049),
	} {
		r := httptest.NewRequest("POST", Path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		require.Equal(t, http.StatusBadRequest, w.Code)
	}
	entries, err := os.ReadDir(dir)
	require.NoError(t, err)
	require.Empty(t, entries)
}

func TestRejectRedirect(t *testing.T) {
	var redirected = make(chan struct{}, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == Path {
			http.Redirect(w, r, "/other", http.StatusTemporaryRedirect)
			return
		}
		redirected <- struct{}{}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	t.Setenv("API_KEY_MOCK_PORT", strings.TrimPrefix(server.URL, "http://127.0.0.1:"))
	require.Error(t, Notify(Created{UserID: 1, TokenID: 2, CreatedTime: 1, MaskedKey: "abcd**********1234"}))
	require.Empty(t, redirected)
}
