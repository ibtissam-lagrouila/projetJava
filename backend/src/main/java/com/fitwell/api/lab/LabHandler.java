package com.fitwell.api.lab;

import com.fitwell.core.http.HttpResponse;
import com.fitwell.core.http.RequestContext;
import com.fitwell.core.middleware.AuthMiddleware;
import com.fitwell.core.security.AuthContext;
import com.fitwell.dao.CandidateDao;
import com.fitwell.dao.CandidateDao.CandidateApplicationRecord;
import com.fitwell.dao.CandidateDao.OfferSummary;
import com.fitwell.dao.InterviewDao;
import com.fitwell.dao.LabDao;
import com.fitwell.dao.LabMemberDao;
import com.fitwell.dao.OfferDao;
import com.fitwell.model.dto.LabDashboardDtos.*;
import com.fitwell.model.dto.OfferDtos.CreateLabOfferRequest;
import com.fitwell.model.enums.ApplicationStatus;
import com.fitwell.service.LabDashboardService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

public final class LabHandler {

    private static final Logger log = LoggerFactory.getLogger(LabHandler.class);

    private final LabDashboardService labDashboardService;
    private final LabMemberDao labMemberDao;
    private final LabDao labDao;
    private final OfferDao offerDao;
    private final CandidateDao candidateDao;
    private final InterviewDao interviewDao;

    public LabHandler(LabDashboardService labDashboardService, LabMemberDao labMemberDao, LabDao labDao, OfferDao offerDao) {
        this(labDashboardService, labMemberDao, labDao, offerDao, null, null);
    }

    public LabHandler(LabDashboardService labDashboardService, LabMemberDao labMemberDao, LabDao labDao, OfferDao offerDao, CandidateDao candidateDao) {
        this(labDashboardService, labMemberDao, labDao, offerDao, candidateDao, null);
    }

    public LabHandler(LabDashboardService labDashboardService, LabMemberDao labMemberDao, LabDao labDao, OfferDao offerDao, CandidateDao candidateDao, InterviewDao interviewDao) {
        this.labDashboardService = labDashboardService;
        this.labMemberDao = labMemberDao;
        this.labDao = labDao;
        this.offerDao = offerDao;
        this.candidateDao = candidateDao;
        this.interviewDao = interviewDao;
    }

    public HttpResponse getDashboard(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        // Check if a specific lab was requested via header (never query param)
        String headerLabId = ctx.getHeader("X-Lab-Id");
        UUID requestedLabId = null;
        if (headerLabId != null && !headerLabId.isBlank()) {
            try {
                requestedLabId = UUID.fromString(headerLabId.trim());
            } catch (IllegalArgumentException e) {
                return HttpResponse.badRequest("Invalid X-Lab-Id header format");
            }
        } else if (auth.labId() != null) {
            requestedLabId = auth.labId();
        }

        String fullName = (auth.user().email() != null && !auth.user().email().isBlank())
                ? auth.user().email().split("@")[0]
                : "Recruiter";

        try {
            LabDashboardResponse resp = labDashboardService.getDashboard(auth.getUserId(), fullName, requestedLabId);
            return HttpResponse.ok(resp);
        } catch (NoSuchElementException e) {
            return HttpResponse.notFound("Lab not found or access not permitted");
        } catch (IllegalArgumentException e) {
            if ("USER_NOT_LAB_MEMBER".equals(e.getMessage())) {
                return HttpResponse.forbidden("User is not a member of any laboratory");
            }
            return HttpResponse.badRequest(e.getMessage());
        }
    }

    public HttpResponse shortlistCandidates(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        ShortlistCandidatesRequest req = ctx.parseJsonBody(ShortlistCandidatesRequest.class);
        if (req == null || req.applicationIds() == null || req.applicationIds().isEmpty()) {
            return HttpResponse.badRequest("applicationIds list is required");
        }

        if (!Boolean.TRUE.equals(req.confirmed())) {
            return HttpResponse.badRequest("Explicit confirmation is required to shortlist candidates");
        }

        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }

        if (labMemberDao.findByUserAndLab(auth.getUserId(), labId).isEmpty()) {
            return HttpResponse.notFound("Lab not found");
        }

        List<UUID> appUuids = new ArrayList<>();
        for (String idStr : req.applicationIds()) {
            try {
                appUuids.add(UUID.fromString(idStr));
            } catch (IllegalArgumentException ignored) {}
        }

        int count = labDashboardService.shortlistCandidates(labId, appUuids, auth.getUserId());
        return HttpResponse.ok(Map.of(
                "message", "Successfully shortlisted " + count + " candidates",
                "shortlistedCount", count
        ));
    }

    public HttpResponse createOffer(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }

        var membershipOpt = labMemberDao.findByUserAndLab(auth.getUserId(), labId);
        if (membershipOpt.isEmpty()) {
            return HttpResponse.notFound("Lab not found");
        }

        CreateLabOfferRequest req = ctx.parseJsonBody(CreateLabOfferRequest.class);
        if (req == null || req.title() == null || req.title().isBlank()) {
            return HttpResponse.badRequest("Offer title is required");
        }

        UUID offerId = offerDao.createLabOffer(labId, req);
        log.info("Lab {} created offer {} (title: '{}')", labId, offerId, req.title());
        return HttpResponse.created(Map.of(
                "id", offerId.toString(),
                "message", "Offer published successfully"
        ));
    }

    public HttpResponse getOffers(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }

        boolean openOnly = "true".equalsIgnoreCase(ctx.getQueryParam("open"));
        var list = openOnly
                ? offerDao.findOpenOffersByLab(labId, LocalDate.now(ZoneId.of("Africa/Casablanca")))
                : offerDao.findOffersByLab(labId);
        return HttpResponse.ok(list);
    }

    public HttpResponse getOffer(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        UUID offerId;
        try {
            offerId = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid offer ID");
        }
        var detail = offerDao.findLabOfferDetail(labId, offerId);
        if (detail.isEmpty()) {
            return HttpResponse.notFound("Offer not found");
        }
        return HttpResponse.ok(detail.get());
    }

    public HttpResponse updateOffer(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        UUID offerId;
        try {
            offerId = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid offer ID");
        }
        CreateLabOfferRequest req = ctx.parseJsonBody(CreateLabOfferRequest.class);
        if (req == null || req.title() == null || req.title().isBlank()) {
            return HttpResponse.badRequest("Offer title is required");
        }
        boolean updated = offerDao.updateLabOffer(labId, offerId, req);
        if (!updated) {
            return HttpResponse.notFound("Offer not found");
        }
        return HttpResponse.ok(Map.of(
                "id", offerId.toString(),
                "message", "Offer updated successfully"
        ));
    }

    public HttpResponse deleteOffer(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        var membershipOpt = labMemberDao.findByUserAndLab(auth.getUserId(), labId);
        if (membershipOpt.isEmpty()) {
            return HttpResponse.notFound("Lab not found");
        }
        UUID offerId;
        try {
            offerId = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid offer ID");
        }
        boolean deleted = offerDao.deleteLabOffer(labId, offerId);
        if (!deleted) {
            return HttpResponse.notFound("Offer not found");
        }
        log.info("Lab {} deleted offer {}", labId, offerId);
        return HttpResponse.ok(Map.of(
                "id", offerId.toString(),
                "message", "Offer deleted successfully"
        ));
    }

    public HttpResponse getInterviews(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        var membershipOpt = labMemberDao.findByUserAndLab(auth.getUserId(), labId);
        if (membershipOpt.isEmpty()) {
            return HttpResponse.notFound("Lab not found");
        }
        LocalDate weekStart = null;
        String weekStartParam = ctx.getQueryParam("weekStart");
        if (weekStartParam != null && !weekStartParam.isBlank()) {
            try {
                weekStart = LocalDate.parse(weekStartParam.trim());
            } catch (Exception e) {
                return HttpResponse.badRequest("Invalid weekStart date format (expected YYYY-MM-DD)");
            }
        }
        return HttpResponse.ok(labDashboardService.getWeekInterviews(labId, weekStart));
    }

    public HttpResponse confirmInterview(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }
        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        UUID interviewId;
        try {
            interviewId = UUID.fromString(ctx.getPathParam("id"));
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid interview ID");
        }
        boolean confirmed = labDashboardService.confirmInterview(labId, interviewId);
        if (!confirmed) {
            return HttpResponse.notFound("Interview not found");
        }
        return HttpResponse.ok(Map.of(
                "id", interviewId.toString(),
                "status", "CONFIRMED"
        ));
    }

    public HttpResponse getCandidates(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }

        if (candidateDao == null) {
            return HttpResponse.ok(Map.of("columns", Map.of("new", List.of(), "shortlisted", List.of(), "interview", List.of(), "decision", List.of())));
        }

        String offerIdParam = ctx.getQueryParam("offerId");
        UUID requestedOfferId = null;
        if (offerIdParam != null && !offerIdParam.isBlank() && !"all".equalsIgnoreCase(offerIdParam)) {
            try {
                requestedOfferId = UUID.fromString(offerIdParam.trim());
            } catch (IllegalArgumentException ignored) {}
        }

        List<OfferSummary> offers = candidateDao.findLabOffersWithCounts(labId);
        UUID activeOfferId = requestedOfferId;
        String activeOfferTitle = "All offers";

        boolean allOffers = "all".equalsIgnoreCase(offerIdParam);
        if (allOffers) {
            activeOfferId = null;
            activeOfferTitle = "All offers";
        } else if (activeOfferId == null && !offers.isEmpty()) {
            OfferSummary preferred = offers.stream()
                    .filter(o -> o.candidateCount() > 0)
                    .findFirst()
                    .orElse(offers.get(0));
            activeOfferId = preferred.offerId();
            activeOfferTitle = preferred.title();
        } else if (activeOfferId != null) {
            for (OfferSummary o : offers) {
                if (o.offerId().equals(activeOfferId)) {
                    activeOfferTitle = o.title();
                    break;
                }
            }
        }

        List<CandidateApplicationRecord> rawList = candidateDao.findCandidates(labId, activeOfferId);
        Map<UUID, Integer> matchScores = labDashboardService.matchPercentagesForLab(labId);

        List<Map<String, Object>> newCol = new ArrayList<>();
        List<Map<String, Object>> shortlistedCol = new ArrayList<>();
        List<Map<String, Object>> interviewCol = new ArrayList<>();
        List<Map<String, Object>> decisionCol = new ArrayList<>();

        for (CandidateApplicationRecord r : rawList) {
            Integer score = matchScores.get(r.applicationId());
            Map<String, Object> card = new LinkedHashMap<>();
            card.put("id", r.applicationId().toString());
            card.put("studentId", r.studentId().toString());
            card.put("offerId", r.offerId().toString());
            card.put("offerTitle", r.offerTitle());
            card.put("studentName", r.studentName());
            card.put("level", r.level());
            card.put("fieldOfStudy", r.fieldOfStudy());
            card.put("university", r.university());
            card.put("skills", r.skills() != null ? r.skills() : List.of());
            card.put("matchScore", score);
            card.put("status", r.status());
            card.put("appliedAt", r.sentAt().toString());
            card.put("lastActivityAt", r.lastActivityAt().toString());
            card.put("coverLetter", r.coverLetter());

            String st = r.status() != null ? r.status().toUpperCase() : "SENT";
            switch (st) {
                case "SHORTLISTED" -> shortlistedCol.add(card);
                case "INTERVIEW" -> interviewCol.add(card);
                case "DECISION_ACCEPTED", "DECISION_REJECTED" -> decisionCol.add(card);
                case "SENT", "REVIEWED" -> newCol.add(card);
                default -> { }
            }
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("selectedOfferId", activeOfferId != null ? activeOfferId.toString() : null);
        resp.put("selectedOfferTitle", activeOfferTitle);
        resp.put("offers", offers);
        resp.put("columns", Map.of(
                "new", newCol,
                "shortlisted", shortlistedCol,
                "interview", interviewCol,
                "decision", decisionCol
        ));
        resp.put("counts", Map.of(
                "new", newCol.size(),
                "shortlisted", shortlistedCol.size(),
                "interview", interviewCol.size(),
                "decision", decisionCol.size(),
                "total", rawList.size()
        ));

        return HttpResponse.ok(resp);
    }

    public HttpResponse updateApplicationStatus(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }

        String appIdStr = ctx.getPathParam("id");
        UUID appId;
        try {
            appId = UUID.fromString(appIdStr);
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid application ID");
        }

        record StatusUpdateReq(String status) {}
        StatusUpdateReq req = ctx.parseJsonBody(StatusUpdateReq.class);
        if (req == null || req.status() == null || req.status().isBlank()) {
            return HttpResponse.badRequest("status is required");
        }

        ApplicationStatus newStatus = ApplicationStatus.fromString(req.status());
        if (newStatus == null) {
            return HttpResponse.badRequest("Invalid application status: " + req.status());
        }

        if (candidateDao == null) {
            return HttpResponse.badRequest("Candidate DAO not configured");
        }

        boolean updated = candidateDao.updateApplicationStatus(labId, appId, newStatus, auth.getUserId());
        if (!updated) {
            // Rule: "Réponds 404 (pas 403) pour les ressources d'autrui"
            return HttpResponse.notFound("Candidate application not found");
        }

        return HttpResponse.ok(Map.of(
                "id", appId.toString(),
                "status", newStatus.name(),
                "message", "Status updated successfully to " + newStatus.name()
        ));
    }

    public HttpResponse getCandidateDetail(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }

        String appIdStr = ctx.getPathParam("id");
        UUID appId;
        try {
            appId = UUID.fromString(appIdStr);
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid candidate application ID format");
        }

        if (interviewDao == null) {
            return HttpResponse.notFound("Candidate application not found");
        }

        var detailOpt = interviewDao.getCandidateReviewDetail(labId, appId);
        if (detailOpt.isEmpty()) {
            return HttpResponse.notFound("Candidate application not found");
        }

        return HttpResponse.ok(detailOpt.get());
    }

    public HttpResponse inviteCandidate(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        UUID labId = resolveLabId(auth, ctx.getHeader("X-Lab-Id"));
        if (labId == null) {
            return HttpResponse.forbidden("User is not a member of any laboratory");
        }
        var membershipOpt = labMemberDao.findByUserAndLab(auth.getUserId(), labId);
        if (membershipOpt.isEmpty()) {
            return HttpResponse.notFound("Lab not found");
        }

        String appIdStr = ctx.getPathParam("id");
        UUID appId;
        try {
            appId = UUID.fromString(appIdStr);
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid application ID");
        }

        record InviteReq(String scheduledTime, String locationOrLink, String notes, Boolean candidateAgreed) {}
        InviteReq req = ctx.parseJsonBody(InviteReq.class);

        java.time.Instant schedTime = null;
        if (req != null && req.scheduledTime() != null && !req.scheduledTime().isBlank()) {
            try {
                schedTime = java.time.Instant.parse(req.scheduledTime());
            } catch (Exception e) {
                try {
                    schedTime = java.time.LocalDateTime.parse(req.scheduledTime())
                            .atZone(java.time.ZoneId.of("Africa/Casablanca")).toInstant();
                } catch (Exception ignored) {}
            }
        }
        if (schedTime == null) {
            schedTime = java.time.Instant.now().plusSeconds(86400 * 3); // 3 days in advance default
        }

        boolean confirmed = req != null && Boolean.TRUE.equals(req.candidateAgreed());
        String interviewStatus = confirmed ? "CONFIRMED" : "PROPOSED";

        String link = req != null && req.locationOrLink() != null && !req.locationOrLink().isBlank()
                ? req.locationOrLink().trim()
                : "https://meet.fitwell.ma/genomics-interview";
        String notes = req != null ? req.notes() : null;

        if (interviewDao == null) {
            return HttpResponse.badRequest("Interview service unavailable");
        }

        UUID intId = interviewDao.scheduleInterview(labId, appId, schedTime, link, notes, confirmed, auth.getUserId());
        if (intId == null) {
            return HttpResponse.notFound("Candidate application not found");
        }

        var conflicts = interviewDao.findConflictingInterviews(labId, appId, schedTime);
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("interviewId", intId.toString());
        resp.put("applicationId", appId.toString());
        resp.put("status", "INTERVIEW");
        resp.put("interviewStatus", interviewStatus);
        resp.put("scheduledTime", schedTime.toString());
        resp.put("locationOrLink", link);
        resp.put("conflicts", conflicts);
        if (!conflicts.isEmpty()) {
            var first = conflicts.get(0);
            resp.put("conflictWarning",
                    "You already have another interview scheduled around this time with "
                            + first.studentName() + " (" + first.offerTitle() + ").");
        }
        resp.put("message", confirmed
                ? "Interview confirmed and added to calendar"
                : "Candidate invited to interview successfully");
        return HttpResponse.ok(resp);
    }

    private UUID resolveLabId(AuthContext auth, String headerLabId) throws Exception {
        if (headerLabId != null && !headerLabId.isBlank()) {
            try {
                return UUID.fromString(headerLabId.trim());
            } catch (IllegalArgumentException ignored) {}
        }
        if (auth.labId() != null) {
            return auth.labId();
        }
        var memberships = labMemberDao.findAllByUserId(auth.getUserId());
        return memberships.isEmpty() ? null : memberships.get(0).labId();
    }
}
