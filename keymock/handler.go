package keymock

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"sync"

	"github.com/QuantumNous/new-api/common"
)

var masked = regexp.MustCompile(`^[a-zA-Z0-9]{4}\*{10}[a-zA-Z0-9]{4}$`)

// Handler keeps a separate append-only creation history for each user.
func Handler(dir string) http.Handler {
	var mu sync.Mutex
	mux := http.NewServeMux()
	registerUserRoutes(mux, dir)
	mux.HandleFunc("POST "+Path, func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Content-Type") != "application/json" || r.Header.Get("Origin") != "" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 2048))
		var event Created
		if err != nil || common.Unmarshal(data, &event) != nil || event.UserID <= 0 || event.TokenID <= 0 || event.CreatedTime <= 0 || len(event.Name) > 50 || !masked.MatchString(event.MaskedKey) {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		// Re-encode the allowlisted fields so extra request fields never reach disk.
		line, err := common.Marshal(event)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		path := filepath.Join(dir, strconv.Itoa(event.UserID)+".jsonl")
		f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0600)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		_, err = f.Write(append(line, '\n'))
		closeErr := f.Close()
		if err != nil || closeErr != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	return mux
}
