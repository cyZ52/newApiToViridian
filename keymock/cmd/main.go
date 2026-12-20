package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"github.com/QuantumNous/new-api/keymock"
)

func main() {
	port := os.Getenv("API_KEY_MOCK_PORT")
	if port == "" {
		port = "19091"
	}
	const dir = "keymock/data"
	if err := os.MkdirAll(dir, 0700); err != nil {
		log.Fatal(err)
	}
	server := http.Server{Addr: "127.0.0.1:" + port, Handler: keymock.Handler(dir), ReadTimeout: 3 * time.Second, WriteTimeout: 3 * time.Second, IdleTimeout: 30 * time.Second}
	log.Printf("Listening on %s%s", server.Addr, keymock.Path)
	log.Fatal(server.ListenAndServe())
}
