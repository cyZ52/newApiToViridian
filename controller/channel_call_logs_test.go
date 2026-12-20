package controller

import (
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/keymock"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestChannelCallLogs(t *testing.T) {
	t.Setenv("MOCK_SERVICE_TOKEN", strings.Repeat("x", 32))
	server := httptest.NewServer(keymock.Handler(t.TempDir()))
	defer server.Close()
	t.Setenv("API_KEY_MOCK_PORT", strings.TrimPrefix(server.URL, "http://127.0.0.1:"))
	router := gin.New()
	router.GET("/logs", func(c *gin.Context) { c.Set("id", 1) }, GetChannelCallLogs)
	fetch := func() *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/logs", nil))
		return w
	}
	w := fetch()
	require.Equal(t, 200, w.Code)
	var result struct {
		Success bool                  `json:"success"`
		Data    []keymock.ChannelCall `json:"data"`
	}
	require.NoError(t, common.Unmarshal(w.Body.Bytes(), &result))
	require.True(t, result.Success)
	require.Len(t, result.Data, 60)
	require.Equal(t, "mock-1-0060", result.Data[0].RequestID)
	require.Equal(t, 429, result.Data[2].Status)
	require.Greater(t, result.Data[0].CreatedAt, result.Data[1].CreatedAt)
	require.Equal(t, w.Body.String(), fetch().Body.String())
	server.Close()
	require.Equal(t, 502, fetch().Code)
	t.Setenv("API_KEY_MOCK_PORT", "")
	require.Equal(t, 502, fetch().Code)
}

func TestChannelCallLogsRejectInvalidData(t *testing.T) {
	t.Setenv("MOCK_SERVICE_TOKEN", strings.Repeat("x", 32))
	for _, body := range []string{"null", "[{}]", "invalid", `[{"request_id":"mock-2-0001","created_at":1,"channel":"x","model":"m","status":200}]`, strings.Repeat(" ", 256<<10) + "[]"} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(body)) }))
		t.Setenv("API_KEY_MOCK_PORT", strings.TrimPrefix(server.URL, "http://127.0.0.1:"))
		_, err := keymock.FetchChannelCalls(t.Context(), 1)
		server.Close()
		require.Error(t, err)
	}
}

func TestPersonalMockIsolation(t *testing.T) {
	dir := t.TempDir()
	server := httptest.NewServer(keymock.Handler(dir))
	defer server.Close()
	t.Setenv("API_KEY_MOCK_PORT", strings.TrimPrefix(server.URL, "http://127.0.0.1:"))
	t.Setenv("MOCK_SERVICE_TOKEN", strings.Repeat("a", 32))
	t.Setenv("MOCK_ENCRYPTION_KEY", base64.StdEncoding.EncodeToString([]byte(strings.Repeat("b", 32))))
	const secret = "fake-test-value-123456"
	request := func(uid int, method, path, body string, status int) string {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Set("id", uid)
		c.Request = httptest.NewRequest(method, "/keys?user_id=99", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		c.Request.Header.Set("X-Mock-User", "99")
		c.Params = gin.Params{{Key: "id", Value: path}}
		ManageUploadedKeys(c)
		require.Equal(t, status, w.Code)
		require.NotContains(t, w.Body.String(), secret)
		require.NotContains(t, w.Body.String(), "ciphertext")
		return w.Body.String()
	}
	payload := `{"user_id":99,"name":"demo","key":"` + secret + `"}`
	request(0, "POST", "", payload, 401)
	request(1, "POST", "", `{"key":"bad"}`, 400)
	saved := request(1, "POST", "", payload, 200)
	var receipt struct {
		Data keymock.KeyInfo `json:"data"`
	}
	require.NoError(t, common.Unmarshal([]byte(saved), &receipt))
	require.Equal(t, "****3456", receipt.Data.Masked)
	data, err := os.ReadFile(filepath.Join(dir, "1.keys.json"))
	require.NoError(t, err)
	require.NotContains(t, string(data), secret)
	require.Contains(t, string(data), "ciphertext")
	request(1, "POST", "", payload, 409)
	require.Contains(t, request(2, "GET", "", "", 200), `"data":[]`)
	id := receipt.Data.ID
	request(2, "PATCH", id, `{"enabled":false}`, 404)
	request(2, "DELETE", id, "", 404)
	require.Contains(t, request(1, "PATCH", id, `{"enabled":false}`, 200), `"enabled":false`)
	require.Contains(t, request(1, "PATCH", id, `{"enabled":true}`, 200), `"enabled":true`)
	require.Contains(t, request(1, "DELETE", id, "", 200), `"data":[]`)
	seen := map[string]bool{}
	for _, uid := range []int{1, 2} {
		calls, err := keymock.FetchChannelCalls(t.Context(), uid)
		require.NoError(t, err)
		bills, err := keymock.FetchBills(t.Context(), uid)
		require.NoError(t, err)
		require.Len(t, bills, len(calls))
		for i, call := range calls {
			require.False(t, seen[call.RequestID])
			seen[call.RequestID] = true
			require.Equal(t, call.RequestID, bills[i].RequestID)
			require.Equal(t, call.Status == 200, bills[i].Amount > 0)
		}
	}
	resp, err := http.Get(server.URL + keymock.CallLogsPath)
	require.NoError(t, err)
	resp.Body.Close()
	require.Equal(t, 403, resp.StatusCode)
}
