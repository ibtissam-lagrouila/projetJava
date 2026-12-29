package com.fitwell.api.student;

import com.fitwell.core.http.HttpResponse;
import com.fitwell.core.http.HttpStatus;
import com.fitwell.core.http.RequestContext;
import com.fitwell.core.middleware.AuthMiddleware;
import com.fitwell.core.security.AuthContext;
import com.fitwell.dao.OfferDao;
import com.fitwell.dao.OfferDao.OfferRecord;
import com.fitwell.dao.SourceDao;
import com.fitwell.dao.StudentProfileDao;
import com.fitwell.dao.StudentProfileDao.StudentFullProfile;
import com.fitwell.model.dto.OfferDtos.*;
import com.fitwell.service.MatchingService;
import com.fitwell.service.OfferLinkVerifierService;
import com.fitwell.service.QueryParserService;
import com.fitwell.service.sourcing.model.SourceRecord;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

public final class OfferHandler {

    private final OfferDao offerDao;
    private final StudentProfileDao studentProfileDao;
    private final MatchingService matchingService;
    private final QueryParserService queryParserService;
    private final OfferLinkVerifierService linkVerifier;
    private final SourceDao sourceDao;
    private final com.fitwell.dao.MessageDao messageDao;
    private final com.fitwell.dao.LabMemberDao labMemberDao;

    public OfferHandler(OfferDao offerDao,
            StudentProfileDao studentProfileDao,
            MatchingService matchingService,
            QueryParserService queryParserService) {
        this(offerDao, studentProfileDao, matchingService, queryParserService, new OfferLinkVerifierService(), null);
    }

    public OfferHandler(OfferDao offerDao,
            StudentProfileDao studentProfileDao,
            MatchingService matchingService,
            QueryParserService queryParserService,
            SourceDao sourceDao) {
        this(offerDao, studentProfileDao, matchingService, queryParserService, new OfferLinkVerifierService(),
                sourceDao);
    }

    public OfferHandler(OfferDao offerDao,
            StudentProfileDao studentProfileDao,
            MatchingService matchingService,
            QueryParserService queryParserService,
            OfferLinkVerifierService linkVerifier) {
        this(offerDao, studentProfileDao, matchingService, queryParserService, linkVerifier, null);
    }

    public OfferHandler(OfferDao offerDao,
            StudentProfileDao studentProfileDao,
            MatchingService matchingService,
            QueryParserService queryParserService,
            OfferLinkVerifierService linkVerifier,
            SourceDao sourceDao) {
        this.offerDao = offerDao;
        this.studentProfileDao = studentProfileDao;
        this.matchingService = matchingService;
        this.queryParserService = queryParserService;
        this.linkVerifier = linkVerifier != null ? linkVerifier : new OfferLinkVerifierService();
        this.sourceDao = sourceDao;
        this.messageDao = null;
        this.labMemberDao = null;
    }

    public OfferHandler(OfferDao offerDao,
            StudentProfileDao studentProfileDao,
            MatchingService matchingService,
            QueryParserService queryParserService,
            OfferLinkVerifierService linkVerifier,
            SourceDao sourceDao,
            com.fitwell.dao.MessageDao messageDao,
            com.fitwell.dao.LabMemberDao labMemberDao) {

        this.offerDao = offerDao;
        this.studentProfileDao = studentProfileDao;
        this.matchingService = matchingService;
        this.queryParserService = queryParserService;
        this.linkVerifier = linkVerifier != null ? linkVerifier : new OfferLinkVerifierService();
        this.sourceDao = sourceDao;
        this.messageDao = messageDao;
        this.labMemberDao = labMemberDao;
    }

    public HttpResponse getOffers(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        StudentFullProfile profile = null;
        if (auth != null && auth.user() != null) {
            profile = studentProfileDao.findFullProfileByUserId(auth.getUserId()).orElse(null);
        }

        String freeQuery = ctx.getQueryParam("query");
        String cityFilter = ctx.getQueryParam("city");
        String domainFilter = ctx.getQueryParam("domain");
        String durationParam = ctx.getQueryParam("duration");
        String minScoreParam = ctx.getQueryParam("minScore");
        String sortBy = ctx.getQueryParam("sort"); // "bestMatch" or "closesSoon"

        ParsedQueryResponse parsedQuery = null;
        if (freeQuery != null && !freeQuery.isBlank()) {
            parsedQuery = queryParserService.parse(freeQuery);
        }

        List<OfferRecord> rawOffers = offerDao.findPublishedOffers();
        List<OfferCardResponse> scoredOffers = new ArrayList<>();

        int minScore = 0;
        if (minScoreParam != null && !minScoreParam.isBlank()) {
            try {
                minScore = Integer.parseInt(minScoreParam);
            } catch (NumberFormatException ignored) {
            }
        }

        Set<String> deeplinkNames = Set.of(
                "linkedin jobs", "linkedin", "rekrute", "emploi.ma", "stagiaires.ma",
                "anapec", "emploi-public.ma", "bayt", "indeed maroc", "ma.indeed.com",
                "jobsquare", "optioncarriere", "dreamjob");

        for (OfferRecord offer : rawOffers) {
            String srcNameLower = (offer.sourceName() != null ? offer.sourceName() : "").toLowerCase(Locale.ROOT);
            if (deeplinkNames.contains(srcNameLower) || "DEEPLINK".equalsIgnoreCase(offer.origin())) {
                continue; // DEEPLINK sources never produce offer cards
            }

            if (freeQuery != null && !freeQuery.isBlank() && !matchesSearchQuery(offer, freeQuery, parsedQuery)) {
                continue;
            }

            ScoreBreakdown score = matchingService.computeScore(profile, offer, parsedQuery);

            // Filter by minimum score
            if (score.overallScore() < minScore) {
                continue;
            }

            // Filter by city if explicit dropdown filter is set (not "all")
            if (cityFilter != null && !cityFilter.isBlank() && !"all".equalsIgnoreCase(cityFilter)) {
                String loc = (offer.location() != null ? offer.location() : "").toLowerCase(Locale.ROOT);
                String cFilter = cityFilter.toLowerCase(Locale.ROOT);
                if (!loc.contains(cFilter)) {
                    continue;
                }
            }

            // Filter by domain if explicit dropdown filter is set (not "all")
            if (domainFilter != null && !domainFilter.isBlank() && !"all".equalsIgnoreCase(domainFilter)) {
                String dOffer = (offer.domain() != null ? offer.domain() : "").toLowerCase(Locale.ROOT);
                String dFilter = domainFilter.toLowerCase(Locale.ROOT);
                if (!dOffer.contains(dFilter)) {
                    continue;
                }
            }

            // Filter by duration if explicit dropdown filter is set (not "all")
            if (durationParam != null && !durationParam.isBlank() && !"all".equalsIgnoreCase(durationParam)) {
                try {
                    int d = Integer.parseInt(durationParam);
                    if (offer.durationMonths() != d) {
                        continue;
                    }
                } catch (NumberFormatException ignored) {
                }
            }

            scoredOffers.add(mapRecordToCardResponse(offer, score));
        }

        // Sort: "MAY_BE_CLOSED" always sinks to the bottom
        java.util.Comparator<OfferCardResponse> statusComparator = (a, b) -> {
            boolean aMay = a.isMayBeClosed();
            boolean bMay = b.isMayBeClosed();
            return Boolean.compare(aMay, bMay);
        };

        if ("closesSoon".equalsIgnoreCase(sortBy)) {
            scoredOffers.sort(statusComparator.thenComparing((a, b) -> {
                int cmp = Long.compare(a.daysRemaining(), b.daysRemaining());
                if (cmp != 0)
                    return cmp;
                return Integer.compare(b.score().overallScore(), a.score().overallScore());
            }));
        } else {
            // Default: "MAY_BE_CLOSED" at bottom, then overall match score desc, then
            // remaining days asc
            scoredOffers.sort(statusComparator.thenComparing((a, b) -> {
                int scoreCmp = Integer.compare(b.score().overallScore(), a.score().overallScore());
                if (scoreCmp != 0)
                    return scoreCmp;
                return Long.compare(a.daysRemaining(), b.daysRemaining());
            }));
        }

        String joobleKey = System.getenv("JOOBLE_API_KEY");
        boolean hasJooble = joobleKey != null && !joobleKey.isBlank();
        int liveExternalSourceCount = 0;
        if (sourceDao != null) {
            try {
                liveExternalSourceCount = sourceDao.countLiveExternalSources();
            } catch (Exception ignored) {
            }
        }
        boolean hasActiveCareerSources = offerDao.hasActiveExternalSources() || liveExternalSourceCount > 0;
        boolean externalSourcesConfigured = hasJooble || hasActiveCareerSources;
        String externalSourcesMissingReason = externalSourcesConfigured
                ? null
                : "No live external source connected. JOOBLE_API_KEY is not configured and no active approved CareerPageSource or remote feed is registered.";

        List<DeeplinkSourceItem> deeplinkSources = new ArrayList<>();
        if (sourceDao != null) {
            try {
                List<SourceRecord> dlList = sourceDao.findActiveDeeplinks();
                String keywords = freeQuery != null ? freeQuery : "";
                String city = (parsedQuery != null && parsedQuery.city() != null)
                        ? parsedQuery.city()
                        : (cityFilter != null ? cityFilter : "");
                for (SourceRecord dl : dlList) {
                    String searchUrl = buildDeeplinkUrl(dl.searchUrlTemplate(), dl.url(), keywords, city);
                    if (searchUrl != null) {
                        deeplinkSources.add(new DeeplinkSourceItem(
                                dl.id().toString(),
                                dl.name(),
                                dl.domain(),
                                searchUrl,
                                dl.notes()));
                    }
                }
            } catch (Exception ignored) {
            }
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("offers", scoredOffers);
        resp.put("totalCount", scoredOffers.size());
        resp.put("externalSourcesConfigured", externalSourcesConfigured);
        resp.put("liveExternalSourceCount", liveExternalSourceCount);
        resp.put("deeplinkSources", deeplinkSources);
        if (externalSourcesMissingReason != null) {
            resp.put("externalSourcesMissingReason", externalSourcesMissingReason);
        }
        if (parsedQuery != null) {
            resp.put("parsedQuery", parsedQuery);
        }

        return HttpResponse.ok(resp);
    }

    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
    private static final Set<String> SEARCH_STOP_WORDS = Set.of(
            "i", "me", "my", "want", "to", "work", "on", "in", "for", "about", "around",
            "a", "an", "the", "of", "with", "and", "or", "at", "looking", "need", "find",
            "month", "months", "mois", "one", "two", "three", "four", "five", "six",
            "seven", "eight", "nine", "ten", "eleven", "twelve",
            "je", "veux", "un", "une", "des", "le", "la", "les", "de", "du", "d", "l",
            "en", "au", "aux", "pour", "sur", "dans", "avec", "et", "ou", "vers",
            "environ", "moi", "cherche", "rechercher", "trouver", "deux", "trois",
            "quatre", "cinq", "sept", "huit", "neuf", "dix", "onze", "douze"
    );
    private static final Map<String, Set<String>> CITY_ALIASES = Map.of(
            "casablanca", Set.of("casablanca", "casa"),
            "fes", Set.of("fes", "fez"),
            "tangier", Set.of("tangier", "tanger"),
            "marrakech", Set.of("marrakech", "marrakesh"),
            "kenitra", Set.of("kenitra")
    );

    static String normalizeSearchText(String value) {
        if (value == null || value.isBlank()) {
            return "";
        }
        String nfd = Normalizer.normalize(value.toLowerCase(Locale.ROOT), Normalizer.Form.NFD);
        String stripped = COMBINING_MARKS.matcher(nfd).replaceAll("");
        return stripped.replaceAll("[^a-z0-9]+", " ").trim();
    }

    static boolean matchesSearchQuery(OfferRecord offer, String freeQuery, ParsedQueryResponse parsedQuery) {
        String normalizedQuery = normalizeSearchText(freeQuery);
        if (normalizedQuery.isEmpty()) {
            return true;
        }

        // 1. City filter when a Moroccan city was recognized
        Set<String> consumedCityTokens = new HashSet<>();
        if (parsedQuery != null && parsedQuery.city() != null && !parsedQuery.city().isBlank()) {
            String cityKey = normalizeSearchText(parsedQuery.city());
            Set<String> aliases = CITY_ALIASES.getOrDefault(cityKey, Set.of(cityKey));
            consumedCityTokens.addAll(aliases);
            consumedCityTokens.add(cityKey);

            String offerLoc = normalizeSearchText(
                    (offer.location() != null ? offer.location() : "") + " "
                            + (offer.labCity() != null ? offer.labCity() : "")
            );
            boolean cityMatches = aliases.stream().anyMatch(alias -> containsWordOrSubstring(offerLoc, alias));
            if (!cityMatches) {
                return false;
            }
        }

        // 2. Duration filter when a duration was recognized
        if (parsedQuery != null
                && (parsedQuery.minDurationMonths() != null || parsedQuery.maxDurationMonths() != null)) {
            if (parsedQuery.minDurationMonths() != null && offer.durationMonths() < parsedQuery.minDurationMonths()) {
                return false;
            }
            if (parsedQuery.maxDurationMonths() != null && offer.durationMonths() > parsedQuery.maxDurationMonths()) {
                return false;
            }
        }

        // 3. Keyword filter across title, domain, lab/source, location, skills, and description
        StringBuilder haystackBuilder = new StringBuilder();
        appendSearchField(haystackBuilder, offer.title());
        appendSearchField(haystackBuilder, offer.domain());
        appendSearchField(haystackBuilder, offer.labName());
        appendSearchField(haystackBuilder, offer.sourceName());
        appendSearchField(haystackBuilder, offer.location());
        appendSearchField(haystackBuilder, offer.labCity());
        appendSearchField(haystackBuilder, offer.description());
        if (offer.skills() != null) {
            for (SkillItem skill : offer.skills()) {
                appendSearchField(haystackBuilder, skill.name());
            }
        }
        String haystack = haystackBuilder.toString();

        String[] rawTokens = normalizedQuery.split("\\s+");
        for (String token : rawTokens) {
            if (token.isEmpty() || consumedCityTokens.contains(token) || SEARCH_STOP_WORDS.contains(token)) {
                continue;
            }
            if (token.chars().allMatch(Character::isDigit)
                    && parsedQuery != null
                    && (parsedQuery.minDurationMonths() != null || parsedQuery.maxDurationMonths() != null)) {
                continue;
            }
            if (!matchesToken(haystack, token)) {
                return false;
            }
        }
        return true;
    }

    private static void appendSearchField(StringBuilder sb, String value) {
        String norm = normalizeSearchText(value);
        if (!norm.isEmpty()) {
            sb.append(' ').append(norm);
        }
    }

    private static boolean matchesToken(String haystack, String token) {
        if (token.equals("ai") || token.equals("ia")) {
            return containsWord(haystack, "ai")
                    || containsWord(haystack, "ia")
                    || haystack.contains("intelligence artificielle")
                    || haystack.contains("artificial intelligence");
        }
        if (token.equals("image") || token.equals("images")) {
            return haystack.contains("image") || haystack.contains("imaging");
        }
        if (token.length() <= 2) {
            return containsWord(haystack, token);
        }
        if (haystack.contains(token)) {
            return true;
        }
        if (token.length() > 4 && token.endsWith("s")) {
            return haystack.contains(token.substring(0, token.length() - 1));
        }
        return false;
    }

    private static boolean containsWordOrSubstring(String haystack, String term) {
        return term.length() <= 4 ? containsWord(haystack, term) : haystack.contains(term);
    }

    private static boolean containsWord(String haystack, String word) {
        String padded = " " + haystack + " ";
        return padded.contains(" " + word + " ");
    }

    public static String buildDeeplinkUrl(String template, String defaultUrl, String keywords, String city) {
        if (template == null || template.isBlank()) {
            return sanitizeHttpUrl(defaultUrl);
        }
        String encodedKeywords = (keywords != null && !keywords.isBlank())
                ? URLEncoder.encode(keywords.trim(), StandardCharsets.UTF_8)
                : "";
        String encodedCity = (city != null && !city.isBlank())
                ? URLEncoder.encode(city.trim(), StandardCharsets.UTF_8)
                : "";

        String rendered = template.replace("{keywords}", encodedKeywords).replace("{city}", encodedCity);
        return sanitizeHttpUrl(rendered);
    }

    public static String sanitizeHttpUrl(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        try {
            URI uri = URI.create(url.trim());
            String scheme = uri.getScheme();
            if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                return uri.toASCIIString();
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    public HttpResponse getOfferById(RequestContext ctx) throws Exception {
        String idStr = ctx.getPathParam("id");
        UUID offerId;
        try {
            offerId = UUID.fromString(idStr);
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid offer ID format");
        }

        Optional<OfferRecord> offerOpt = offerDao.findOfferById(offerId);
        if (offerOpt.isEmpty()) {
            return HttpResponse.notFound("Offer not found");
        }

        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        boolean isAdmin = auth != null && auth.user() != null && auth.user().role() == com.fitwell.model.enums.Role.ADMIN;
        if (!isAdmin) {
            Optional<Boolean> accessibleOpt = offerDao.checkOfferAccessibleToStudent(offerId);
            if (accessibleOpt.isEmpty() || !accessibleOpt.get()) {
                return HttpResponse.notFound("Offer not found");
            }
        }

        OfferRecord offer = offerOpt.get();

        StudentFullProfile profile = null;
        UUID profileId = null;
        if (auth != null && auth.user() != null) {
            profile = studentProfileDao.findFullProfileByUserId(auth.getUserId()).orElse(null);
            if (profile != null) {
                profileId = profile.id();
            }
        }

        // Record offer view with IP hash for honest tracking
        String ipHash = hashIp(ctx.getClientIp());
        offerDao.recordOfferView(offerId, profileId, ipHash);

        ScoreBreakdown score = matchingService.computeScore(profile, offer);
        OfferCardResponse card = mapRecordToCardResponse(offer, score);

        return HttpResponse.ok(card);
    }

    public HttpResponse parseQuery(RequestContext ctx) throws Exception {
        record ParseReq(String query) {
        }
        ParseReq req = ctx.parseJsonBody(ParseReq.class);
        ParsedQueryResponse parsed = queryParserService.parse(req.query());
        return HttpResponse.ok(parsed);
    }

    public HttpResponse getStudentHome(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        StudentFullProfile profile = studentProfileDao.findFullProfileByUserId(auth.getUserId()).orElse(null);
        UUID profileId = profile != null ? profile.id() : null;

        Map<String, Integer> appCounts = offerDao.getApplicationCountsForStudent(profileId);

        List<OfferRecord> rawOffers = offerDao.findPublishedOffers();
        List<OfferCardResponse> scoredOffers = new ArrayList<>();

        for (OfferRecord o : rawOffers) {
            ScoreBreakdown score = matchingService.computeScore(profile, o);
            scoredOffers.add(mapRecordToCardResponse(o, score));
        }

        // Active offers must rank before offers that may be closed.
        // Within each group, sort by match score descending.
        scoredOffers.sort(
                Comparator.comparing(OfferCardResponse::isMayBeClosed)
                        .thenComparing(
                                Comparator.comparingInt(
                                        (OfferCardResponse offer) -> offer.score().overallScore()).reversed()));

        OfferCardResponse bestMatchToday = !scoredOffers.isEmpty() ? scoredOffers.get(0) : null;
        List<OfferCardResponse> recommended = scoredOffers.stream().skip(1).limit(4).collect(Collectors.toList());
        List<WeeklyActionItem> weeklyActions = offerDao.getWeeklyActionsForStudent(profileId);

        StudentHomeResponse home = new StudentHomeResponse(
                profile != null ? profile.fullName() : auth.user().email(),
                profile != null ? profile.university() : "Moroccan University",
                profile != null ? profile.level() : "Master 1",
                appCounts.getOrDefault("total", 0),
                appCounts.getOrDefault("inReview", 0),
                appCounts.getOrDefault("interview", 0),
                bestMatchToday,
                recommended,
                weeklyActions);

        return HttpResponse.ok(home);
    }

    public HttpResponse applyToOffer(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        StudentFullProfile profile = studentProfileDao.findFullProfileByUserId(auth.getUserId()).orElse(null);
        if (profile == null) {
            return HttpResponse.badRequest("Student profile not found. Please complete profile first.");
        }

        ApplyOfferRequest req = ctx.parseJsonBody(ApplyOfferRequest.class);
        if (req == null || req.offerId() == null) {
            return HttpResponse.badRequest("offerId is required");
        }

        UUID offerId;
        try {
            offerId = UUID.fromString(req.offerId());
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid offer ID format");
        }

        Optional<Boolean> accessibleOpt = offerDao.checkOfferAccessibleToStudent(offerId);
        if (accessibleOpt.isEmpty()) {
            return HttpResponse.notFound("Offer not found");
        }
        if (!accessibleOpt.get()) {
            return HttpResponse.error(HttpStatus.FORBIDDEN, "This offer is no longer accepting applications.");
        }

        boolean isManual = Boolean.TRUE.equals(req.isManualExternal());
        boolean confirmed = Boolean.TRUE.equals(req.confirmed());

        // For internal offers: explicit confirmation is required
        if (!isManual && !confirmed) {
            return HttpResponse.badRequest("Explicit confirmation is required before applying with Fitwell.");
        }

        String snapshotJson = com.fitwell.core.json.JsonCodec.toJson(profile);
        var application = offerDao.submitApplication(profile.id(), offerId, req.coverLetter(), isManual, confirmed,
                snapshotJson);
        // Create a conversation only for confirmed internal applications
        if (!isManual && confirmed) {
            var offerOpt = offerDao.findOfferById(offerId);

            if (offerOpt.isPresent() && offerOpt.get().labId() != null) {
                UUID labId = offerOpt.get().labId();

                List<UUID> labUserIds = labMemberDao.findUserIdsByLabId(labId);

                messageDao.createOrGetThread(
                        application.id(),
                        auth.getUserId(),
                        labUserIds);
            }
        }
        String msg = isManual
                ? "External application tracking recorded in Applications"
                : "Application submitted successfully via Fitwell";

        return HttpResponse.created(Map.of(
                "message", msg,
                "application", application));
    }

    public HttpResponse verifyOfferLink(RequestContext ctx) throws Exception {
        String idStr = ctx.getPathParam("id");
        UUID offerId;
        try {
            offerId = UUID.fromString(idStr);
        } catch (IllegalArgumentException e) {
            return HttpResponse.badRequest("Invalid offer ID format");
        }

        Optional<OfferRecord> offerOpt = offerDao.findOfferById(offerId);
        if (offerOpt.isEmpty()) {
            return HttpResponse.notFound("Offer not found");
        }

        OfferRecord offer = offerOpt.get();
        if (!"SOURCED".equalsIgnoreCase(offer.origin()) || offer.sourceUrl() == null || offer.sourceUrl().isBlank()) {
            return HttpResponse.ok(Map.of(
                    "alive", true,
                    "status", offer.status(),
                    "sourceUrl", offer.sourceUrl() != null ? offer.sourceUrl() : ""));
        }

        var verification = linkVerifier.verify(offer.sourceUrl());
        if (!verification.alive()) {
            offerDao.markOfferDead(offerId, LocalDate.now(offerDao.getClock()));
            return HttpResponse.ok(Map.of(
                    "alive", false,
                    "status", "MAY_BE_CLOSED",
                    "reason", verification.reason(),
                    "sourceUrl", offer.sourceUrl()));
        }

        return HttpResponse.ok(Map.of(
                "alive", true,
                "status", offer.status(),
                "sourceUrl", offer.sourceUrl()));
    }

    public HttpResponse getMyApplications(RequestContext ctx) throws Exception {
        AuthContext auth = ctx.getAttribute(AuthMiddleware.AUTH_ATTRIBUTE);
        if (auth == null || auth.user() == null) {
            return HttpResponse.unauthorized("Authentication required");
        }

        StudentFullProfile profile = studentProfileDao.findFullProfileByUserId(auth.getUserId()).orElse(null);
        if (profile == null) {
            return HttpResponse.ok(Map.of("applications", List.of()));
        }

        List<OfferDao.StudentApplicationItem> apps = offerDao.getStudentApplicationsList(profile.id());
        return HttpResponse.ok(Map.of("applications", apps));
    }

    private OfferCardResponse mapRecordToCardResponse(OfferRecord o, ScoreBreakdown score) {
        boolean isMayBeClosed = "MAY_BE_CLOSED".equalsIgnoreCase(o.status());
        return new OfferCardResponse(
                o.id(),
                o.labId(),
                o.labName(),
                o.labUniversity(),
                o.labCity(),
                o.title(),
                o.domain(),
                o.durationMonths(),
                o.startDate(),
                o.location(),
                o.compensationType(),
                o.compensationAmount(),
                o.description(),
                o.tasks(),
                o.places(),
                o.status(),
                o.origin(),
                o.sourceName(),
                o.sourceUrl(),
                o.closesAt(),
                o.daysRemaining(),
                o.skills(),
                score,
                o.displayDate(),
                isMayBeClosed);
    }

    private String hashIp(String ip) {
        if (ip == null)
            return "unknown";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(ip.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return "hash-err";
        }
    }
}
