package keymock

import (
	"bytes"
	"errors"
	"net/http"
	"os"
	"strconv"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const Path = "/events/api-key-created"

type Created struct {
	UserID      int    `json:"user_id"`
	TokenID     int    `json:"token_id"`
	Name        string `json:"name"`
	MaskedKey   string `json:"masked_key"`
	CreatedTime int64  `json:"created_time"`
}

// Only allow a loopback port. Never forward events to a proxy or redirect.
var client = &http.Client{
	Timeout:       750 * time.Millisecond,
	Transport:     &http.Transport{MaxIdleConnsPerHost: 4, IdleConnTimeout: 30 * time.Second},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func baseURL() (string, error) {
	port := os.Getenv("API_KEY_MOCK_PORT")
	if port == "" {
		return "", errors.New("mock disabled")
	}
	n, err := strconv.ParseUint(port, 10, 16)
	if err != nil || n == 0 {
		return "", errors.New("invalid mock port")
	}
	return "http://127.0.0.1:" + port, nil
}

func Notify(event Created) error {
	if os.Getenv("API_KEY_MOCK_PORT") == "" {
		return nil
	}
	base, err := baseURL()
	if err != nil {
		return err
	}
	body, err := common.Marshal(event)
	if err != nil {
		return err
	}
	resp, err := client.Post(base+Path, "application/json", bytes.NewReader(body))
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		return errors.New("mock rejected event")
	}
	return nil
}
