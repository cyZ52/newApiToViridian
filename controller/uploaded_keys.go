package controller

import (
	"io"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/keymock"
	"github.com/gin-gonic/gin"
)

var uploadedKeyPattern = regexp.MustCompile(`^[!-~]+$`)

func ManageUploadedKeys(c *gin.Context) {
	uid := c.GetInt("id")
	if uid <= 0 {
		c.AbortWithStatus(401)
		return
	}
	method := c.Request.Method
	var input struct {
		Name    string `json:"name"`
		Key     string `json:"key"`
		Enabled *bool  `json:"enabled"`
	}
	if method == http.MethodPost || method == http.MethodPatch {
		data, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 8192))
		if c.ContentType() != "application/json" || err != nil || common.Unmarshal(data, &input) != nil {
			c.AbortWithStatus(400)
			return
		}
	}
	var result any
	var err error
	if method == http.MethodPost {
		name := strings.TrimSpace(input.Name)
		if name == "" || utf8.RuneCountInString(name) > 40 || len(name) > 160 || len(input.Key) < 12 || len(input.Key) > 4096 || !uploadedKeyPattern.MatchString(input.Key) || strings.Contains(name, input.Key) {
			c.AbortWithStatus(400)
			return
		}
		result, err = keymock.SaveKey(c.Request.Context(), uid, name, input.Key)
	} else {
		if method == http.MethodPatch && input.Enabled == nil {
			c.AbortWithStatus(400)
			return
		}
		result, err = keymock.ManageKeys(c.Request.Context(), uid, method, c.Param("id"), input.Enabled)
	}
	switch err {
	case nil:
		common.ApiSuccess(c, result)
	case keymock.ErrConflict:
		c.AbortWithStatus(409)
	case keymock.ErrMissing:
		c.AbortWithStatus(404)
	default:
		c.AbortWithStatus(502)
	}
}

func GetPersonalBills(c *gin.Context) {
	bills, err := keymock.FetchBills(c.Request.Context(), c.GetInt("id"))
	if err != nil {
		c.AbortWithStatus(502)
		return
	}
	common.ApiSuccess(c, bills)
}
