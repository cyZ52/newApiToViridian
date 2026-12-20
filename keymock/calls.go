package keymock

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"
)

const CallLogsPath = "/channel-call-logs"

type ChannelCall struct {
	RequestID string `json:"request_id"`
	CreatedAt int64  `json:"created_at"`
	Channel   string `json:"channel"`
	Model     string `json:"model"`
	Status    int    `json:"status"`
	LatencyMS int    `json:"latency_ms"`
}

// Keep the sample stable across refreshes and pagination for this process.
func sampleCalls(now time.Time, uid int) []ChannelCall {
	channels := []struct{ name, model string }{
		{"OpenAI East", "gpt-4o-mini"}, {"Anthropic West", "claude-sonnet-4"},
		{"Gemini Asia", "gemini-2.5-flash"}, {"DeepSeek Direct", "deepseek-chat"},
	}
	codes := []int{200, 200, 429, 200, 200, 502, 200, 200, 200, 504, 200}
	calls := make([]ChannelCall, 60)
	for i := range calls {
		ch := channels[(i+uid%len(channels))%len(channels)]
		latency := 110 + (i*173)%1800
		code := codes[i%len(codes)]
		if code == 504 {
			latency = 30000
		}
		calls[i] = ChannelCall{RequestID: fmt.Sprintf("mock-%d-%04d", uid, len(calls)-i), CreatedAt: now.Add(-time.Duration(i) * 3 * time.Hour).Unix(), Channel: ch.name, Model: ch.model, Status: code, LatencyMS: latency}
	}
	return calls
}

func ownsCall(uid int, id string) bool { return strings.HasPrefix(id, fmt.Sprintf("mock-%d-", uid)) }
func FetchChannelCalls(ctx context.Context, uid int) ([]ChannelCall, error) {
	var calls []ChannelCall
	if err := request(ctx, uid, http.MethodGet, CallLogsPath, nil, &calls); err != nil {
		return nil, err
	}
	if calls == nil {
		return nil, fmt.Errorf("invalid mock response")
	}
	for _, call := range calls {
		if !ownsCall(uid, call.RequestID) || call.CreatedAt <= 0 || call.Channel == "" || call.Model == "" || call.Status < 100 || call.Status > 599 || call.LatencyMS < 0 {
			return nil, fmt.Errorf("invalid mock record")
		}
	}
	return calls, nil
}
