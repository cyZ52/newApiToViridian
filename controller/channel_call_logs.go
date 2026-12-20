package controller

import (
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/keymock"
	"github.com/gin-gonic/gin"
)

func GetChannelCallLogs(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	calls, err := keymock.FetchChannelCalls(c.Request.Context(), c.GetInt("id"))
	if err != nil {
		c.JSON(http.StatusBadGateway, gin.H{"success": false, "message": "Failed to load channel call logs"})
		return
	}
	common.ApiSuccess(c, calls)
}
