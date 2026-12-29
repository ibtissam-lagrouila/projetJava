package com.fitwell.api.admin;

import com.fitwell.core.http.HttpResponse;
import com.fitwell.core.http.RequestContext;
import com.fitwell.core.middleware.AuthMiddleware;
import com.fitwell.core.security.AuthContext;
import com.fitwell.dao.AdminDao;

import java.util.*;

public final class AdminHandler {

    private final AdminDao adminDao;

    public AdminHandler(AdminDao adminDao) {
        this.adminDao = adminDao;
    }

    public HttpResponse getOverview(RequestContext ctx) throws Exception {
        return HttpResponse.ok(adminDao.getOverviewData());
    }

    public HttpResponse getLabsAndClaims(RequestContext ctx) throws Exception {
        return HttpResponse.ok(adminDao.getLabsAndClaims());
    }

    public HttpResponse approveClaim(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        UUID id;
        try {
            id = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid ID format");
        }
        boolean ok = adminDao.approveClaimOrLab(id, "CLAIM", auth != null ? auth.getUserId() : null);
        if (!ok) {
            return HttpResponse.notFound("Claim request not found or already processed");
        }
        return HttpResponse.ok(Map.of("status", "APPROVED", "id", id.toString()));
    }

    public HttpResponse rejectClaim(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        UUID id;
        try {
            id = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid ID format");
        }
        boolean ok = adminDao.rejectClaimOrLab(id, "CLAIM", auth != null ? auth.getUserId() : null);
        if (!ok) {
            return HttpResponse.notFound("Claim request not found or already processed");
        }
        return HttpResponse.ok(Map.of("status", "REJECTED", "id", id.toString()));
    }

    public HttpResponse approveLab(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        UUID id;
        try {
            id = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid lab ID format");
        }
        boolean ok = adminDao.approveClaimOrLab(id, "LAB_SIGNUP", auth != null ? auth.getUserId() : null);
        if (!ok) {
            return HttpResponse.notFound("Lab not found");
        }
        return HttpResponse.ok(Map.of("status", "APPROVED", "labId", id.toString()));
    }

    public HttpResponse rejectLab(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        UUID id;
        try {
            id = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid lab ID format");
        }
        boolean ok = adminDao.rejectClaimOrLab(id, "LAB_SIGNUP", auth != null ? auth.getUserId() : null);
        if (!ok) {
            return HttpResponse.notFound("Lab not found");
        }
        return HttpResponse.ok(Map.of("status", "REJECTED", "labId", id.toString()));
    }

    public HttpResponse getRules(RequestContext ctx) throws Exception {
        return HttpResponse.ok(adminDao.getRules());
    }

    public record SaveRulesReq(
            String publicationMode,
            Integer confidenceThreshold,
            Boolean blockDuplicates,
            Boolean flagFreeEmail,
            Boolean showSourceOnOffers
    ) {}

    public HttpResponse saveRules(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        SaveRulesReq req = ctx.parseJsonBody(SaveRulesReq.class);
        if (req == null) {
            return HttpResponse.badRequest("Rules payload is required");
        }
        Map<String, String> updates = new LinkedHashMap<>();
        if (req.publicationMode() != null && !req.publicationMode().isBlank()) {
            String mode = req.publicationMode().trim().toUpperCase(Locale.ROOT);
            if (!Set.of("ALWAYS_REVIEW", "ABOVE_THRESHOLD", "TRUSTED_SOURCES_ONLY").contains(mode)) {
                return HttpResponse.badRequest("Invalid publication mode: " + mode);
            }
            updates.put("publication_mode", mode);
        }
        if (req.confidenceThreshold() != null) {
            int clamped = Math.max(50, Math.min(100, req.confidenceThreshold()));
            updates.put("confidence_threshold", String.valueOf(clamped));
        }
        if (req.blockDuplicates() != null) {
            updates.put("block_duplicates", String.valueOf(req.blockDuplicates()));
        }
        if (req.flagFreeEmail() != null) {
            updates.put("flag_free_email", String.valueOf(req.flagFreeEmail()));
        }
        if (req.showSourceOnOffers() != null) {
            updates.put("show_source_on_offers", String.valueOf(req.showSourceOnOffers()));
        }
        return HttpResponse.ok(adminDao.saveRules(updates, auth != null ? auth.getUserId() : null));
    }
}
