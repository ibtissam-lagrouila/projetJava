package com.fitwell.api.admin;

import com.fitwell.core.http.HttpResponse;
import com.fitwell.core.http.RequestContext;
import com.fitwell.core.middleware.AuthMiddleware;
import com.fitwell.core.security.AuthContext;
import com.fitwell.dao.AdminDao;
import com.fitwell.service.GeminiModerationService;

import java.util.Map;
import java.util.UUID;

public final class AdminHandler {

    private final AdminDao adminDao;
    private final GeminiModerationService moderationService;

    public AdminHandler(AdminDao adminDao) {
        this(adminDao, null);
    }

    public AdminHandler(AdminDao adminDao, GeminiModerationService moderationService) {
        this.adminDao = adminDao;
        this.moderationService = moderationService;
    }

    public record ReasonReq(String reason) {}

    public HttpResponse getOverview(RequestContext ctx) throws Exception {
        return HttpResponse.ok(adminDao.getOverviewData());
    }

    public HttpResponse getLabsAndClaims(RequestContext ctx) throws Exception {
        String search = ctx.getQueryParam("q");
        return HttpResponse.ok(adminDao.getLabsAndClaims(search));
    }

    public HttpResponse suspendLab(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid lab ID format");
        String reason = readReasonOptional(ctx);
        boolean ok = adminDao.suspendLab(id, reason, actorId(ctx));
        if (!ok) return HttpResponse.notFound("Lab not found");
        return HttpResponse.ok(Map.of("status", "SUSPENDED", "labId", id.toString()));
    }

    public HttpResponse reactivateLab(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid lab ID format");
        boolean ok = adminDao.reactivateLab(id, actorId(ctx));
        if (!ok) return HttpResponse.notFound("Lab not found");
        return HttpResponse.ok(Map.of("status", "APPROVED", "labId", id.toString()));
    }

    public HttpResponse suspendStudent(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid user ID format");
        String reason = readReasonOptional(ctx);
        boolean ok = adminDao.suspendStudent(id, reason, actorId(ctx));
        if (!ok) return HttpResponse.notFound("Student not found");
        return HttpResponse.ok(Map.of("isActive", false, "userId", id.toString()));
    }

    public HttpResponse reactivateStudent(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid user ID format");
        boolean ok = adminDao.reactivateStudent(id, actorId(ctx));
        if (!ok) return HttpResponse.notFound("Student not found");
        return HttpResponse.ok(Map.of("isActive", true, "userId", id.toString()));
    }

    public HttpResponse getOffers(RequestContext ctx) throws Exception {
        String search = ctx.getQueryParam("q");
        String labIdStr = ctx.getQueryParam("labId");
        UUID labId = null;
        if (labIdStr != null && !labIdStr.isBlank() && !"ALL".equalsIgnoreCase(labIdStr)) {
            labId = parseUuid(labIdStr);
            if (labId == null) return HttpResponse.badRequest("Invalid labId filter");
        }
        String city = ctx.getQueryParam("city");
        String status = ctx.getQueryParam("status");
        return HttpResponse.ok(adminDao.getOffers(search, labId, city, status));
    }

    public HttpResponse getOfferDetail(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid offer ID format");
        var opt = adminDao.getOfferDetail(id);
        if (opt.isEmpty()) return HttpResponse.notFound("Offer not found");
        return HttpResponse.ok(opt.get());
    }

    public HttpResponse hideOffer(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid offer ID format");
        String reason = readReasonOptional(ctx);
        if (reason == null || reason.isBlank()) {
            return HttpResponse.badRequest("A reason is required to hide an offer.");
        }
        boolean ok = adminDao.hideOffer(id, reason, actorId(ctx));
        if (!ok) return HttpResponse.notFound("Offer not found");
        return HttpResponse.ok(Map.of("isHidden", true, "offerId", id.toString()));
    }

    public HttpResponse restoreOffer(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid offer ID format");
        boolean ok = adminDao.restoreOffer(id, actorId(ctx));
        if (!ok) return HttpResponse.notFound("Offer not found");
        return HttpResponse.ok(Map.of("isHidden", false, "offerId", id.toString()));
    }

    public HttpResponse analyzeOffer(RequestContext ctx) throws Exception {
        UUID id = parseUuid(ctx.getPathParam("id"));
        if (id == null) return HttpResponse.badRequest("Invalid offer ID format");
        if (moderationService == null) {
            return HttpResponse.error(
                    com.fitwell.core.http.HttpStatus.SERVICE_UNAVAILABLE,
                    "AI moderation assistant is not configured on the server.");
        }
        var opt = adminDao.getOfferDetail(id);
        if (opt.isEmpty()) return HttpResponse.notFound("Offer not found");
        try {
            var result = moderationService.analyzeOffer(opt.get());
            return HttpResponse.ok(result);
        } catch (GeminiModerationService.ModerationException e) {
            return HttpResponse.error(e.getStatus(), e.getMessage());
        }
    }

    private static String readReasonOptional(RequestContext ctx) {
        try {
            String raw = ctx.getBodyAsString();
            if (raw == null || raw.isBlank()) return "";
            ReasonReq req = ctx.parseJsonBody(ReasonReq.class);
            return req != null && req.reason() != null ? req.reason().trim() : "";
        } catch (Exception e) {
            return "";
        }
    }

    private static UUID parseUuid(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return UUID.fromString(value.trim());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static UUID actorId(RequestContext ctx) {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        return auth != null ? auth.getUserId() : null;
    }
}
