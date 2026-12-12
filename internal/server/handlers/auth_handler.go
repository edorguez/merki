package handlers

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/middleware"
	"github.com/edorguez/merki/internal/server/services"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
	"github.com/edorguez/merki/pkg/utils"
)

type AuthHandler struct {
	authService services.AuthService
	syncService services.SyncService
}

func NewAuthHandler(authService services.AuthService, syncService services.SyncService) *AuthHandler {
	return &AuthHandler{
		authService: authService,
		syncService: syncService,
	}
}

func (h *AuthHandler) SyncUser(c *gin.Context) {
	user, ok := middleware.GetUserFromContext(c)
	if !ok {
		utils.UnauthorizedResponse(c)
		return
	}

	var req dto.SyncUserRequest
	if !bindAndValidate(c, &req) {
		return
	}

	// Only allow safe profile updates (name). Client-supplied email,
	// isAnonymous, isPremium, authProvider, and premiumUntil are ignored.
	if strings.TrimSpace(req.Name) != "" {
		updated, err := h.authService.UpdateProfile(c.Request.Context(), user.ID, &req.Name)
		if err != nil {
			h.handleError(c, err)
			return
		}
		user = updated
	}

	var premiumUntil string
	if user.PremiumUntil != nil {
		premiumUntil = user.PremiumUntil.Format(time.RFC3339)
	}

	resp := dto.SyncUserResponse{
		ID:               user.ID.String(),
		BetterAuthUserID: user.BetterAuthUserID,
		Email:            user.Email,
		Name:             user.Name,
		AuthProvider:     user.AuthProvider,
		IsPremium:        user.IsActivePremium(),
		IsAnonymous:      user.IsAnonymous,
		PremiumUntil:     premiumUntil,
		CreatedAt:        user.CreatedAt.Format(time.RFC3339),
		UpdatedAt:        user.UpdatedAt.Format(time.RFC3339),
	}
	utils.SuccessResponse(c, resp)
}

func (h *AuthHandler) GetMe(c *gin.Context) {
	userID, ok := middleware.GetUserIDFromContext(c)
	if !ok {
		utils.UnauthorizedResponse(c)
		return
	}

	user, ok := middleware.GetUserFromContext(c)
	if !ok {
		utils.SuccessResponse(c, dto.GetMeResponse{UserID: userID})
		return
	}

	var premiumUntil *string
	if user.PremiumUntil != nil {
		formatted := user.PremiumUntil.Format(time.RFC3339)
		premiumUntil = &formatted
	}

	utils.SuccessResponse(c, dto.GetMeResponse{
		UserID:       userID,
		Name:         user.Name,
		IsPremium:    user.IsActivePremium(),
		IsAnonymous:  user.IsAnonymous,
		PremiumUntil: premiumUntil,
	})
}

func (h *AuthHandler) RequestPasswordReset(c *gin.Context) {
	var req dto.ForgotPasswordRequest
	if !bindAndValidate(c, &req) {
		return
	}

	if err := h.authService.SendPasswordResetEmail(c.Request.Context(), req.Email, req.Name, req.ResetURL); err != nil {
		utils.InternalErrorResponse(c)
		return
	}

	utils.SuccessResponse(c, gin.H{"message": "email de restablecimiento enviado"})
}

func (h *AuthHandler) DeleteAccount(c *gin.Context) {
	user, ok := middleware.GetUserFromContext(c)
	if !ok {
		utils.UnauthorizedResponse(c)
		return
	}

	authHeader := c.GetHeader("Authorization")
	parts := strings.Split(authHeader, " ")
	if len(parts) != 2 || parts[0] != "Bearer" {
		utils.UnauthorizedResponse(c)
		return
	}

	if err := h.authService.DeleteAccount(c.Request.Context(), user, parts[1]); err != nil {
		h.handleError(c, err)
		return
	}

	utils.SuccessResponse(c, gin.H{"message": "cuenta eliminada"})
}

func (h *AuthHandler) MigrateUserData(c *gin.Context) {
	isInternal := middleware.IsInternalRequest(c)
	if !isInternal {
		if _, ok := middleware.GetUserFromContext(c); !ok {
			utils.UnauthorizedResponse(c)
			return
		}
	}

	var req dto.MigrateUserDataRequest
	if !bindAndValidate(c, &req) {
		return
	}

	if !isInternal {
		user, _ := middleware.GetUserFromContext(c)
		if !user.IsAnonymous || user.BetterAuthUserID != req.FromBetterAuthUserId || len(req.Operations) > 0 {
			utils.ForbiddenResponse(c)
			return
		}
	}

	sourceUser, destUser, err := h.authService.MigrateUserData(
		c.Request.Context(),
		req.FromBetterAuthUserId,
		req.ToBetterAuthUserId,
		req.Email,
		req.Name,
		req.AuthProvider,
	)
	if err != nil {
		h.handleError(c, err)
		return
	}

	var syncResp *dto.SyncResponse
	if len(req.Operations) > 0 && sourceUser != nil && destUser != nil {
		syncResp, err = h.syncService.MigrateUserData(c.Request.Context(), sourceUser.ID, destUser.ID, req.Operations)
		if err != nil {
			h.handleError(c, err)
			return
		}
	}

	resp := gin.H{"message": "data migrated successfully"}
	if syncResp != nil {
		resp["sync"] = syncResp
	}
	utils.SuccessResponse(c, resp)
}

func (h *AuthHandler) handleError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, apperrors.ErrConflict):
		utils.ErrorResponse(c, http.StatusConflict, "el usuario ya existe")
	case errors.Is(err, apperrors.ErrUnauthorized):
		utils.UnauthorizedResponse(c)
	case errors.Is(err, apperrors.ErrForbidden):
		utils.ForbiddenResponse(c)
	case errors.Is(err, apperrors.ErrNotFound):
		utils.NotFoundResponse(c, "usuario")
	default:
		utils.InternalErrorResponse(c)
	}
}
