package keymock

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
)

const KeysPath = "/api/v1/keys"
const BillsPath = "/api/v1/bills"

type KeyInfo struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Masked    string `json:"masked_key"`
	Enabled   bool   `json:"enabled"`
	CreatedAt int64  `json:"created_at"`
}

type sealedKey struct {
	KeyInfo
	Ciphertext []byte `json:"ciphertext"`
}

type Bill struct {
	RequestID string `json:"request_id"`
	CreatedAt int64  `json:"created_at"`
	Model     string `json:"model"`
	Channel   string `json:"channel"`
	Amount    int    `json:"amount_cents"`
}

var ErrConflict = errors.New("duplicate key")
var ErrMissing = errors.New("key not found")
var keyID = regexp.MustCompile("^[a-f0-9]{32}$")

// Requests are scoped by the authenticated gateway, never by browser input.
func request(ctx context.Context, uid int, method, path string, input, output any) error {
	base, err := baseURL()
	if err != nil {
		return err
	}
	token := os.Getenv("MOCK_SERVICE_TOKEN")
	if uid <= 0 || len(token) < 32 {
		return errors.New("missing mock credentials")
	}
	var data []byte
	if input != nil {
		data, err = common.Marshal(input)
		if err != nil {
			return err
		}
	}
	req, err := http.NewRequestWithContext(ctx, method, base+path, bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("X-Mock-User", strconv.Itoa(uid))
	req.Header.Set("Content-Type", "application/json")
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == 409 {
		return ErrConflict
	}
	if resp.StatusCode == 404 {
		return ErrMissing
	}
	if resp.StatusCode != 200 {
		return fmt.Errorf("mock returned %d", resp.StatusCode)
	}
	const limit = 256 << 10
	body, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil || len(body) > limit || common.Unmarshal(body, output) != nil {
		return errors.New("invalid mock response")
	}
	return nil
}

func SaveKey(ctx context.Context, uid int, name, secret string) (KeyInfo, error) {
	var info KeyInfo
	if len(secret) < 12 || len(secret) > 4096 {
		return info, errors.New("invalid key length")
	}
	master, err := base64.StdEncoding.DecodeString(os.Getenv("MOCK_ENCRYPTION_KEY"))
	if err != nil || len(master) != 32 {
		return info, errors.New("missing encryption key")
	}
	block, err := aes.NewCipher(master)
	if err != nil {
		return info, err
	}
	gcm, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return info, err
	}
	mac := hmac.New(sha256.New, master)
	fmt.Fprintf(mac, "mock-key:%d:%s", uid, secret)
	id := hex.EncodeToString(mac.Sum(nil)[:16])
	record := sealedKey{KeyInfo: KeyInfo{ID: id, Name: name, Masked: "****" + secret[len(secret)-4:], Enabled: true, CreatedAt: time.Now().Unix()},
		Ciphertext: gcm.Seal(nil, nil, []byte(secret), []byte(fmt.Sprintf("%d:%s", uid, id)))}
	err = request(ctx, uid, http.MethodPost, KeysPath, record, &info)
	if err == nil && info.ID != id {
		return KeyInfo{}, errors.New("invalid receipt")
	}
	return info, err
}

func ManageKeys(ctx context.Context, uid int, method, id string, enabled *bool) ([]KeyInfo, error) {
	path := KeysPath
	if method != http.MethodGet {
		if !keyID.MatchString(id) {
			return nil, ErrMissing
		}
		path += "/" + id
	}
	var keys []KeyInfo
	err := request(ctx, uid, method, path, enabled, &keys)
	return keys, err
}

func FetchBills(ctx context.Context, uid int) ([]Bill, error) {
	var bills []Bill
	err := request(ctx, uid, http.MethodGet, BillsPath, nil, &bills)
	if err == nil && bills == nil {
		return nil, errors.New("missing bills")
	}
	for _, b := range bills {
		if !ownsCall(uid, b.RequestID) || b.Amount < 0 || b.CreatedAt <= 0 {
			return nil, errors.New("invalid bill")
		}
	}
	return bills, err
}

func registerUserRoutes(mux *http.ServeMux, dir string) {
	started := time.Now()
	var mu sync.Mutex
	private := func(pattern string, fn func(http.ResponseWriter, *http.Request, int)) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "no-store")
			token := os.Getenv("MOCK_SERVICE_TOKEN")
			uid, err := strconv.Atoi(r.Header.Get("X-Mock-User"))
			if len(token) < 32 || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+token)) != 1 || err != nil || uid <= 0 || r.Header.Get("Origin") != "" {
				w.WriteHeader(403)
				return
			}
			fn(w, r, uid)
		})
	}
	private("GET "+CallLogsPath, func(w http.ResponseWriter, r *http.Request, uid int) {
		reply(w, sampleCalls(started, uid))
	})
	private("GET "+BillsPath, func(w http.ResponseWriter, r *http.Request, uid int) {
		bills := []Bill{}
		for i, c := range sampleCalls(started, uid) {
			amount := 0
			if c.Status == 200 {
				amount = 1 + i%9
			}
			bills = append(bills, Bill{RequestID: c.RequestID, CreatedAt: c.CreatedAt, Model: c.Model, Channel: c.Channel, Amount: amount})
		}
		reply(w, bills)
	})
	keys := func(w http.ResponseWriter, r *http.Request, uid int) {
		mu.Lock()
		defer mu.Unlock()
		path := filepath.Join(dir, strconv.Itoa(uid)+".keys.json")
		var stored []sealedKey
		data, err := os.ReadFile(path)
		if err == nil {
			err = common.Unmarshal(data, &stored)
		}
		if err != nil && !os.IsNotExist(err) {
			w.WriteHeader(500)
			return
		}
		id := r.PathValue("id")
		index := -1
		var receipt KeyInfo
		switch r.Method {
		case http.MethodPost:
			var item sealedKey
			if !decodeBody(w, r, &item) || !keyID.MatchString(item.ID) || len(item.Ciphertext) < 40 || len(item.Masked) != 8 || !strings.HasPrefix(item.Masked, "****") || len(item.Name) > 160 {
				w.WriteHeader(400)
				return
			}
			for _, k := range stored {
				if k.ID == item.ID {
					w.WriteHeader(409)
					return
				}
			}
			if len(stored) >= 500 {
				w.WriteHeader(422)
				return
			}
			stored = append(stored, item)
			receipt = item.KeyInfo
		case http.MethodPatch, http.MethodDelete:
			for i, k := range stored {
				if k.ID == id {
					index = i
					break
				}
			}
			if index < 0 {
				w.WriteHeader(404)
				return
			}
			if r.Method == http.MethodDelete {
				stored = append(stored[:index], stored[index+1:]...)
			} else {
				var enabled *bool
				if !decodeBody(w, r, &enabled) || enabled == nil {
					w.WriteHeader(400)
					return
				}
				stored[index].Enabled = *enabled
			}
		}
		if r.Method != http.MethodGet {
			data, err = common.Marshal(stored)
			if err == nil {
				err = os.WriteFile(path+".tmp", data, 0600)
			}
			if err == nil {
				err = os.Rename(path+".tmp", path)
			}
			if err != nil {
				os.Remove(path + ".tmp")
				w.WriteHeader(500)
				return
			}
		}
		if r.Method == http.MethodPost {
			reply(w, receipt)
			return
		}
		items := make([]KeyInfo, 0, len(stored))
		for _, k := range stored {
			items = append(items, k.KeyInfo)
		}
		reply(w, items)
	}
	private("GET "+KeysPath, keys)
	private("POST "+KeysPath, keys)
	private("PATCH "+KeysPath+"/{id}", keys)
	private("DELETE "+KeysPath+"/{id}", keys)
}

func decodeBody(w http.ResponseWriter, r *http.Request, value any) bool {
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16384))
	return err == nil && common.Unmarshal(data, value) == nil
}

func reply(w http.ResponseWriter, data any) {
	body, err := common.Marshal(data)
	if err != nil {
		w.WriteHeader(500)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write(body)
}
